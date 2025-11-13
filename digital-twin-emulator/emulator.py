# digital-twin-emulator/emulator.py
import paho.mqtt.client as mqtt
import time
import json
import random
import os
import threading
import math

# --- Configuration ---
MQTT_BROKER = os.getenv('MQTT_BROKER', 'mosquitto')
MQTT_PORT = int(os.getenv('MQTT_PORT', 1883))
NUM_DEVICES = int(os.getenv('NUM_DEVICES', 3))

# --- Simulation Constants ---
BASE_TEMP = 22.0  # Average temperature in Celsius
BASE_HUMIDITY = 55.0  # Average humidity in %
TEMP_DAY_SWING = 8.0  # How much hotter the day is than the night
RAIN_CHANCE_PER_HOUR = 0.15 # 15% chance of rain starting each hour

# --- Simulation State (shared by all devices) ---
weather_lock = threading.Lock()
is_raining = False
rain_end_time = 0

def weather_simulator():
    """A background thread to simulate weather changes."""
    global is_raining, rain_end_time
    while True:
        with weather_lock:
            now = time.time()
            # Check if rain should end
            if is_raining and now > rain_end_time:
                is_raining = False
                print("[WeatherSim]: Rain has stopped.")
            
            # Check if new rain should start (only check on the hour)
            if not is_raining and time.localtime().tm_min == 0:
                if random.random() < RAIN_CHANCE_PER_HOUR:
                    is_raining = True
                    rain_duration = random.randint(1800, 7200) # Rain lasts 30-120 minutes
                    rain_end_time = now + rain_duration
                    print(f"[WeatherSim]: It has started raining for {rain_duration / 60:.0f} minutes.")
        
        time.sleep(60) # Check weather every minute


class Device:
    def __init__(self, device_id):
        self.device_id = device_id
        self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"device_{device_id}")
        
        # --- Stateful Device Properties ---
        # These are now the "source of truth" for the device's state
        self.is_powered_on = True
        self.is_temp_enabled = True
        self.is_humidity_enabled = True
        
        self.telemetry_topic = f"iot/device/{self.device_id}/telemetry"
        self.command_topic = f"iot/device/{self.device_id}/command"
        self.state_topic = f"iot/device/{self.device_id}/state" # New topic to report state

    def on_connect(self, client, userdata, flags, rc, properties):
        if rc == 0:
            print(f"[Device {self.device_id}]: Connected!")
            client.subscribe(self.command_topic)
            # Immediately report its current state upon connection
            self.report_state()
        else:
            print(f"[Device {self.device_id}]: Failed to connect, code {rc}")

    def on_message(self, client, userdata, msg):
        try:
            payload = json.loads(msg.payload.decode())
            command = payload.get("command")
            value = payload.get("value")

            state_changed = False
            if command == "set_power":
                if self.is_powered_on != value:
                    self.is_powered_on = value
                    state_changed = True
                    print(f"[Device {self.device_id}]: Power set to {self.is_powered_on}")
            elif command == "set_temp":
                if self.is_temp_enabled != value:
                    self.is_temp_enabled = value
                    state_changed = True
                    print(f"[Device {self.device_id}]: Temperature sending set to {self.is_temp_enabled}")
            elif command == "set_humidity":
                if self.is_humidity_enabled != value:
                    self.is_humidity_enabled = value
                    state_changed = True
                    print(f"[Device {self.device_id}]: Humidity sending set to {self.is_humidity_enabled}")
            
            if state_changed:
                self.report_state() # Report the new state back to the platform
        except Exception as e:
            print(f"[Device {self.device_id}]: Error processing command: {e}")

    def report_state(self):
        """Publishes the device's current state to the state topic."""
        state_payload = {
            "deviceId": self.device_id,
            "is_powered_on": self.is_powered_on,
            "is_temp_enabled": self.is_temp_enabled,
            "is_humidity_enabled": self.is_humidity_enabled,
            "timestamp": time.time()
        }
        self.client.publish(self.state_topic, json.dumps(state_payload), retain=True)
        print(f"[Device {self.device_id}]: Reported state: {state_payload}")

    def get_believable_telemetry(self):
        """Generates more realistic sensor data based on simulated weather."""
        # Simulate time of day effect on temperature
        hour_of_day = time.localtime().tm_hour
        day_cycle = math.sin(math.pi * (hour_of_day - 6) / 12) # Sine wave peaks at 12 PM
        temp_variation = (TEMP_DAY_SWING / 2) * day_cycle + random.uniform(-0.5, 0.5)
        temperature = BASE_TEMP + temp_variation

        # Simulate humidity
        with weather_lock:
            if is_raining:
                humidity = BASE_HUMIDITY + 25 + random.uniform(-2, 2) # High humidity when raining
            else:
                # Humidity is inversely related to temperature
                humidity = BASE_HUMIDITY - (temp_variation * 2) + random.uniform(-3, 3)
        
        return round(temperature, 2), round(max(0, min(100, humidity)), 2)


    def run(self):
        self.client.on_connect = self.on_connect
        self.client.on_message = self.on_message
        self.client.connect(MQTT_BROKER, MQTT_PORT)
        self.client.loop_start()

        while True:
            # --- The Dormant State Logic ---
            # Even if powered off, the device is still "alive" and listening for commands.
            # It just doesn't send telemetry.
            if self.is_powered_on:
                payload = { "deviceId": self.device_id, "timestamp": time.time() }
                temp, hum = self.get_believable_telemetry()
                
                if self.is_temp_enabled: payload["temperature"] = temp
                if self.is_humidity_enabled: payload["humidity"] = hum

                if self.is_temp_enabled or self.is_humidity_enabled:
                    self.client.publish(self.telemetry_topic, json.dumps(payload))
                    print(f"[Device {self.device_id}]: Sent {json.dumps(payload)}")
            
            time.sleep(random.randint(8, 12))

# --- Main script ---
if __name__ == "__main__":
    # Start the shared weather simulator
    weather_thread = threading.Thread(target=weather_simulator, daemon=True)
    weather_thread.start()
    print("Weather simulator started.")

    threads = []
    for i in range(1, NUM_DEVICES + 1):
        device_id = f"device_{i:03d}"
        device = Device(device_id)
        thread = threading.Thread(target=device.run, daemon=True)
        threads.append(thread)
        thread.start()
        print(f"Started thread for {device_id}")

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("Shutting down.")