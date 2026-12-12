import os

from waitress import serve

from backend.app import create_app

if __name__ == "__main__":
    serve(
        create_app(),
        host="127.0.0.1",
        port=int(os.environ.get("UOH_PORT", "8000")),
        threads=8,
    )
