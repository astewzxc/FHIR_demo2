# --- Stage 1: Build Frontend ---
FROM node:20-slim AS frontend-builder
WORKDIR /app/frontend

# Copy package files and install dependencies
COPY frontend/package*.json ./
RUN npm install

# Copy frontend source and build
COPY frontend/ ./
RUN npm run build

# --- Stage 2: Build Backend & Runtime ---
FROM python:3.11-slim
WORKDIR /app

# Install system dependencies if any (e.g., for mysqlclient)
RUN apt-get update && apt-get install -y \
    build-essential \
    default-libmysqlclient-dev \
    pkg-config \
    && rm -rf /var/lib/apt/lists/*

# Copy backend requirements and install
# We use the requirements.txt from the backend folder
COPY backend/requirements.txt ./backend-requirements.txt
RUN pip install --no-cache-dir -r backend-requirements.txt
RUN pip install --no-cache-dir gunicorn

# Copy backend source
COPY backend/ ./backend/

# Copy the built frontend assets from Stage 1 to where Flask expects them
# According to flask_app.py: static_folder="../frontend/dist"
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Create uploads and session_data directories
RUN mkdir -p uploads session_data

# Set environment variables
ENV FLASK_APP=backend/flask_app.py
ENV PYTHONPATH=/app/backend
ENV PORT=8080

# Expose port 8080
EXPOSE 8080

# Run the application with gunicorn
CMD ["gunicorn", "--bind", "0.0.0.0:8080", "--timeout", "120", "--workers", "2", "backend.flask_app:app"]
