import hashlib, hmac, os, time
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from .config import settings
from .db import Session, User


def hash_password(pw: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    return salt.hex() + "$" + hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 200_000).hex()


def check_password(pw: str, stored: str) -> bool:
    return hmac.compare_digest(hash_password(pw, bytes.fromhex(stored.split("$")[0])), stored)


def make_token(user: User) -> str:
    return jwt.encode({"sub": str(user.id), "ver": user.token_version, "exp": time.time() + 12 * 3600}, settings.jwt_secret, algorithm="HS256")


def current_user(creds: HTTPAuthorizationCredentials = Depends(HTTPBearer())) -> User:
    try:
        claims = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=["HS256"])
        uid, ver = int(claims["sub"]), claims["ver"]
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(401, "Invalid or expired token")
    with Session() as s:
        user = s.get(User, uid)
    if not user or not user.active or user.token_version != ver:
        raise HTTPException(401, "Session is no longer valid")
    return user


def require(*roles: str):
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, f"Requires role: {', '.join(roles)}")
        return user
    return dep
