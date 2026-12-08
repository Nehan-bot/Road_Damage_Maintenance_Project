"""Verify short-lived, server-signed identity tokens from the Next.js BFF."""

from __future__ import annotations

import os

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer


LOCAL_DEV_SECRET = "roadsight-local-development-only-change-before-deploy"
INTERNAL_API_SECRET = os.getenv("INTERNAL_API_SECRET", LOCAL_DEV_SECRET)
AUTH_REQUIRED = os.getenv(
    "AUTH_REQUIRED",
    "true" if os.getenv("NODE_ENV") == "production" else "false",
).lower() in {"1", "true", "yes"}

bearer_scheme = HTTPBearer(auto_error=False)


def validate_auth_configuration() -> None:
    if AUTH_REQUIRED and (
        INTERNAL_API_SECRET == LOCAL_DEV_SECRET
        or len(INTERNAL_API_SECRET) < 32
    ):
        raise RuntimeError(
            "AUTH_REQUIRED is enabled but INTERNAL_API_SECRET is missing, "
            "too short, or still set to the development default."
        )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict:
    if credentials is None:
        if AUTH_REQUIRED:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sign-in is required.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        return {"sub": "local-developer", "email": "local@localhost", "role": "admin"}

    if credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer token required.")

    try:
        claims = jwt.decode(
            credentials.credentials,
            INTERNAL_API_SECRET,
            algorithms=["HS256"],
            issuer="roadsight-web",
            audience="roadsight-api",
            options={"require": ["sub", "role", "exp", "iss", "aud"]},
        )
    except jwt.PyJWTError as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The sign-in session is invalid or expired.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from error

    role = claims.get("role")
    if role not in {"viewer", "inspector", "reviewer", "admin"}:
        raise HTTPException(status_code=403, detail="The account has no valid role.")

    return {
        "sub": claims["sub"],
        "email": claims.get("email"),
        "role": role,
    }


def require_user(user: dict = Depends(get_current_user)) -> dict:
    return user


def require_roles(*roles: str):
    allowed = set(roles)

    def dependency(user: dict = Depends(get_current_user)) -> dict:
        if user.get("role") not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account is not allowed to perform this action.",
            )
        return user

    return dependency
