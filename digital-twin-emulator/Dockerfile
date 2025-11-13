# digital-twin-emulator/Dockerfile
FROM python:3.9-slim
WORKDIR /app
RUN pip install paho-mqtt
COPY emulator.py .
CMD ["python", "-u", "emulator.py"]