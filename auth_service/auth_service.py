from flask import Flask, request, jsonify
from flask_cors import CORS
import bcrypt
import jwt
import redis
import re
from datetime import datetime, timedelta

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "http://localhost:3000"}})
app.config['SECRET_KEY'] = 'supersecretkey'
app.config['TOKEN_EXPIRATION_MINUTES'] = 30


redis_client = redis.Redis(host='localhost', port=6380, db=0)


def is_valid_email(email):
    return re.match(r"[^@]+@[^@]+\.[^@]+", email)


@app.route('/register', methods=['POST'])
def register():
    try:
        data = request.get_json()
        username = data.get('username')
        password = data.get('password')
        email = data.get('email')

        if not username or not password or not email:
            return jsonify({"error": "Username, password, and email are required!"}), 400

        if not is_valid_email(email):
            return jsonify({"error": "Invalid email format!"}), 400


        if redis_client.exists(f'user:{username}'):
            return jsonify({"error": "User already exists!"}), 409


        hashed_pw = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt())

    
        redis_client.hset(f'user:{username}', mapping={
            'password': hashed_pw,
            'email': email,
            'username': username,
            'is_registered': 'true'
        })

        expiration = datetime.utcnow() + timedelta(minutes=app.config['TOKEN_EXPIRATION_MINUTES'])
        token = jwt.encode({'username': username, 'exp': expiration}, app.config['SECRET_KEY'], algorithm='HS256')
        redis_client.set(f'session:{username}', token, ex=app.config['TOKEN_EXPIRATION_MINUTES'] * 60)

        print(f"User {username} registered successfully.")
        return jsonify({"message": "User registered successfully!", "token": token}), 201
    
    except Exception as e:
        print(f"Error during registration: {str(e)}")
        return jsonify({"error": "Internal server error."}), 500


@app.route('/login', methods=['POST'])
def login():
    try:
        data = request.get_json()
        username = data.get('username')
        password = data.get('password')

        if not username or not password:
            return jsonify({"error": "Username and password are required!"}), 400

        stored_pw = redis_client.hget(f'user:{username}', 'password')
        if not stored_pw:
            return jsonify({"error": "Invalid username or password!"}), 401


        if bcrypt.checkpw(password.encode('utf-8'), stored_pw):

            expiration = datetime.utcnow() + timedelta(minutes=app.config['TOKEN_EXPIRATION_MINUTES'])
            token = jwt.encode({'username': username, 'exp': expiration}, app.config['SECRET_KEY'], algorithm='HS256')


            redis_client.set(f'session:{username}', token, ex=app.config['TOKEN_EXPIRATION_MINUTES'] * 60)

            print(f"User {username} logged in successfully. Token: {jwt.decode(token, app.config['SECRET_KEY'], algorithms=['HS256'])}")
            return jsonify({"token": token}), 200
        
        else:
            return jsonify({"error": "Invalid username or password!"}), 401
        
    except Exception as e:
        print(f"Error during login: {str(e)}")
        return jsonify({"error": "Internal server error."}), 500


@app.route('/verify-token', methods=['POST'])
def verify_token():
    try:
        auth_header = request.headers.get('Authorization')
        if not auth_header or not auth_header.startswith("Bearer "):
            return jsonify({"error": "Token is missing!"}), 401

        token = auth_header.split()[1]
        decoded_token = jwt.decode(token, app.config['SECRET_KEY'], algorithms=['HS256'])
        username = decoded_token.get('username')


        stored_token = redis_client.get(f'session:{username}')

        if not stored_token or stored_token.decode('utf-8') != token:
            return jsonify({"error": "Invalid or expired token!"}), 401

        print(f"Token for user {username} is valid.")
        return jsonify({"message": "Token is valid!"}), 200
    
    except jwt.ExpiredSignatureError:
        return jsonify({"error": "Token has expired!"}), 401
    
    except jwt.InvalidTokenError as e:
        print(f"Invalid token: {str(e)}")
        return jsonify({"error": "Invalid token!"}), 401
    
    except Exception as e:
        print(f"Error verifying token: {str(e)}")
        return jsonify({"error": "Internal server error."}), 500

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5001)
