from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import redis
import uvicorn

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

redis_client = redis.StrictRedis(host='localhost', port=6380, decode_responses=True)

@app.get("/search")
async def search_user(username: str = Query(..., min_length=1), current_user: str = Query(...)):
    
    try:
        
        keys = redis_client.keys("user:*")
        users = []

        for key in keys:
            user_data = redis_client.hgetall(key)
            if user_data:
                
                if username.lower() in user_data.get("username", "").lower() and user_data.get("username") != current_user:
                    users.append({
                        "username": user_data["username"],
                        "email": user_data["email"]
                    })

        if not users:
            return JSONResponse(status_code=404, content={"message": "No users found"})

        return {"users": users}

    except Exception as e:
        raise HTTPException(status_code=500, detail="Internal server error")


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=5005)
