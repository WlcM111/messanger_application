from flask import Flask, request, jsonify, send_from_directory
import redis
from PIL import Image
import os
import jwt
from flask_cors import CORS

app = Flask(__name__, static_folder='static')
CORS(app, resources={r"/*": {"origins": "*"}}, methods=["GET", "POST", "OPTIONS"])
redis_client = redis.Redis(host='localhost', port=6380, db=0)

@app.route('/')
def index():
    return send_from_directory("templates", 'index.html')

AVATAR_FOLDER = './avatars'
AVATAR_SIZE = (256, 256)
AUTH_SERVICE_URL = "http://localhost:5001"
app.config['SECRET_KEY'] = 'supersecretkey'

def verify_token(token):
    try:
        decoded_token = jwt.decode(token, app.config['SECRET_KEY'], algorithms=['HS256'])
        return decoded_token
    except jwt.ExpiredSignatureError:
        print("Token has expired.")
        return False
    except jwt.InvalidTokenError:
        print("Invalid token.")
        return False

@app.route('/upload-avatar', methods=['POST'])
def upload_avatar():
    token = request.headers.get('Authorization')
    if not token:
        return jsonify({"message": "Unauthorized"}), 401
    
    decoded_token = verify_token(token.split()[1])
    if not decoded_token:
        return jsonify({"message": "Invalid token!"}), 401

    file = request.files['avatar']
    username = decoded_token['username']
    
    try:
        image = Image.open(file)
        image = image.resize(AVATAR_SIZE, Image.ANTIALIAS)
        
        file_path = os.path.join(AVATAR_FOLDER, f'{username}.png')
        image.save(file_path, 'PNG')
        
        redis_client.hset(f'user:{username}', 'avatar', file_path)
        
        return jsonify({"message": "Avatar uploaded and resized successfully!"}), 200
    
    except Exception as e:
        return jsonify({"message": f"Failed to process avatar: {str(e)}"}), 400

@app.route('/delete-account', methods=['POST'])
def delete_account():
    token = request.headers.get('Authorization')
    if not token:
        return jsonify({"message": "Unauthorized"}), 401

    decoded_token = verify_token(token.split()[1])
    if not decoded_token:
        return jsonify({"message": "Invalid token!"}), 401

    username = decoded_token['username']
    redis_client.delete(f'user:{username}')
    return jsonify({"message": "Account deleted successfully!"}), 200

@app.route('/profile-data/<username>', methods=['GET'])
def profile_data(username):
    token = request.headers.get('Authorization')
    if not token:
        print("Authorization header is missing.")
        return jsonify({"message": "Unauthorized"}), 401

    token = token.split()[1] if ' ' in token else token
    decoded_token = verify_token(token)

    if not decoded_token:
        print("Token verification failed!")
        return jsonify({"message": "Unauthorized"}), 401

    token_username = decoded_token.get('username')
    print(f"Token username: {token_username}, Requested username: {username}")

    if token_username != username:
        print(f"Token username '{token_username}' does not match requested username '{username}'")
        return jsonify({"message": "Unauthorized"}), 403

    user_data = redis_client.hgetall(f'user:{username}')
    if not user_data:
        print(f"User not found in Redis for username: {username}")
        return jsonify({"message": "User not found!"}), 404

    print(f"User data from Redis: {user_data}")
    avatar_path = user_data.get(b'avatar', b'').decode('utf-8') if b'avatar' in user_data else None
    email = user_data.get(b'email', b'').decode('utf-8')

    profile_info = {
        "username": username,
        "avatar_url": avatar_path or "https://via.placeholder.com/256",
        "email": email
    }

    print(f"Returning profile info: {profile_info}")
    return jsonify(profile_info), 200



@app.route('/update-profile', methods=['POST'])
def update_profile():
    token = request.headers.get('Authorization')
    if not token:
        return jsonify({"message": "Unauthorized"}), 401

    decoded_token = verify_token(token.split()[1])
    if not decoded_token:
        return jsonify({"message": "Invalid token!"}), 401

    username = decoded_token['username']
    profile_data = request.json

    redis_client.hset(f'user:{username}', 'name', profile_data.get('name'))
    redis_client.hset(f'user:{username}', 'bio', profile_data.get('bio'))

    return jsonify({"message": "Profile updated successfully!"}), 200

@app.route('/avatars/<path:filename>')
def avatar_static(filename):
    return send_from_directory(AVATAR_FOLDER, filename)

@app.route('/app-version', methods=['GET'])
def app_version():
    version = "1.0.0"
    redis_client.set("app_version", version)
    return jsonify({"version": version}), 200

if __name__ == '__main__':
    if not os.path.exists(AVATAR_FOLDER):
        os.makedirs(AVATAR_FOLDER)
    app.run(debug=True, port=5003)

