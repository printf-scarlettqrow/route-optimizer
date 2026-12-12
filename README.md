# UOH Rutas

Aplicación de la Universidad de O'Higgins (UOH) para planificar y optimizar recorridos de transporte escolar. Backend en Flask (`backend/`) y frontend en React (`frontend/`).

## Requisitos

- Python 3.10 o superior.
- Node.js 20.19 o superior, con npm.

## Para Activar el Backend
Desde la raíz del proyecto, para Windows:

```sh
python3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
python -m backend.app
```

Desde la raíz del proyecto, para MacOS:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m backend.app
```

La API queda en `http://127.0.0.1:8000`.

## Para Activar el Frontend

En otra terminal:

```sh
cd frontend
npm ci
npm run dev
```

Abre la dirección que muestra Vite, normalmente `http://127.0.0.1:5173`. Vite redirige `/api` al backend en el puerto 8000, así que el backend debe estar corriendo.
