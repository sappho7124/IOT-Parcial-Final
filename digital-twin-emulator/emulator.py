# digital-twin-emulator/emulator.py
import paho.mqtt.client as mqtt
import time
import json
import random
import os
import threading

# --- Configuration ---
MQTT_BROKER = os.getenv('MQTT_BROKER', 'mosquitto')
MQTT_PORT = int(os.getenv('MQTT_PORT', 1883))
NUM_DEVICES = int(os.getenv('NUM_DEVICES', 3))

# This class will hold the state for a single device
class Device:
    def __init__(self, device_id):
        self.device_id = device_id
        self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"device_{device_id}")
        self.power = True  # Device is on by default
        self.temp_on = True
        self.humidity_on = True
        self.telemetry_topic = f"iot/device/{self.device_id}/telemetry"
        self.command_topic = f"iot/device/{self.device_id}/command"

    def on_connect(self, client, userdata, flags, rc, properties):
        if rc == 0:
            print(f"[Device {self.device_id}]: Connected to MQTT Broker!")
            # Subscribe to its own command topic
            client.subscribe(self.command_topic)
            print(f"[Device {self.device_id}]: Subscribed to command topic: {self.command_topic}")
        else:
            print(f"[Device {self.device_id}]: Failed to connect, return code {rc}\n")

    def on_message(self, client, userdata, msg):
        try:
            payload = json.loads(msg.payload.decode())
            print(f"[Device {self.device_id}]: Received command: {payload}")
            command = payload.get("command")
            value = payload.get("value")

            if command == "set_power":
                self.power = value
                print(f"[Device {self.device_id}]: Power set to {self.power}")
            elif command == "set_temp":
                self.temp_on = value
                print(f"[Device {self.device_id}]: Temperature sending set to {self.temp_on}")
            elif command == "set_humidity":
                self.humidity_on = value
                print(f"[Device {self.device_id}]: Humidity sending set to {self.humidity_on}")
        except Exception as e:
            print(f"[Device {self.device_id}]: Error processing command: {e}")


    def run(self):
        self.client.on_connect = self.on_connect
        self.client.on_message = self.on_message
        self.client.connect(MQTT_BROKER, MQTT_PORT)
        self.client.loop_start()

        while True:
            if self.power:
                payload = {
                    "deviceId": self.device_id,
                    "timestamp": time.time(),
                }
                if self.temp_on:
                    payload["temperature"] = round(random.uniform(20.0, 30.0), 2)
                if self.humidity_on:
                    payload["humidity"] = round(random.uniform(40.0, 60.0), 2)

                if self.temp_on or self.humidity_on:
                    self.client.publish(self.telemetry_topic, json.dumps(payload))
                    print(f"[Device {self.device_id}]: Sent {json.dumps(payload)}")
            
            time.sleep(random.randint(5, 10)) # Stagger device sends

# --- Main script ---
if __name__ == "__main__":
    threads = []
    for i in range(1, NUM_DEVICES + 1):
        device_id = f"device_{i:03d}" # e.g., device_001, device_002
        device = Device(device_id)
        thread = threading.Thread(target=device.run)
        threads.append(thread)
        thread.start()
        print(f"Started thread for {device_id}")

    # Keep the main thread alive
    for thread in threads:
        thread.join()