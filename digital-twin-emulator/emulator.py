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
BASE_TEMP = 22.0
BASE_HUMIDITY = 55.0
TEMP_DAY_SWING = 8.0
RAIN_CHANCE_PER_HOUR = 0.15

# --- Shared Simulation State ---
weather_lock = threading.Lock()
is_raining = False
rain_end_time = 0

def weather_simulator():
    global is_raining, rain_end_time
    while True:
        with weather_lock:
            now = time.time()
            if is_raining and now > rain_end_time:
                is_raining = False
                print("[WeatherSim]: Rain has stopped.")
            
            # Check for new rain only at the top of the hour to prevent spam
            current_minute = time.localtime().tm_min
            if not is_raining and current_minute == 0:
                if random.random() < RAIN_CHANCE_PER_HOUR:
                    is_raining = True
                    rain_duration = random.randint(1800, 7200)
                    rain_end_time = now + rain_duration
                    print(f"[WeatherSim]: It has started raining for {rain_duration / 60:.0f} minutes.")
        time.sleep(60)

class Device:
    def __init__(self, device_id):
        self.device_id = device_id
        # --- FIX: Ensure Client ID is unique ---
        client_id = f"emulator_{self.device_id}" 
        self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=client_id)
        
        self.is_powered_on = True
        self.is_temp_enabled = True
        self.is_humidity_enabled = True
        
        self.telemetry_topic = f"iot/device/{self.device_id}/telemetry"
        self.command_topic = f"iot/device/{self.device_id}/command"
        self.state_topic = f"iot/device/{self.device_id}/state"

    def on_connect(self, client, userdata, flags, rc, properties):
        if rc == 0:
            print(f"[{self.device_id}]: MQTT client connected successfully.")
            client.subscribe(self.command_topic)
        else:
            print(f"[{self.device_id}]: Failed to connect to MQTT, return code {rc}")

    def on_subscribe(self, client, userdata, mid, reason_code_list, properties):
        if reason_code_list[0].is_failure:
            print(f"[{self.device_id}]: Broker rejected subscription: {reason_code_list[0]}")
        else:
            print(f"[{self.device_id}]: Successfully subscribed to command topic: {self.command_topic}")
            # After successful subscription, report initial state.
            self.report_state()

    def on_message(self, client, userdata, msg):
        print(f"[{self.device_id}]: Raw message received on topic '{msg.topic}'")
        try:
            payload = json.loads(msg.payload.decode())
            command = payload.get("command")
            value = payload.get("value")

            # --- THIS IS THE NEW PART ---
            if command == "get_state":
                print(f"[{self.device_id}]: Received get_state request. Reporting current state.")
                self.report_state()
                return # Exit after handling get_state

            is_true = value is True or str(value).lower() == 'true'
            state_changed = False
            
            if command == "set_power" and self.is_powered_on != is_true:
                self.is_powered_on = is_true
                state_changed = True
            elif command == "set_temp" and self.is_temp_enabled != is_true:
                self.is_temp_enabled = is_true
                state_changed = True
            elif command == "set_humidity" and self.is_humidity_enabled != is_true:
                self.is_humidity_enabled = is_true
                state_changed = True
            
            if state_changed:
                print(f"[{self.device_id}]: State changed via command. New state: Power={self.is_powered_on}, Temp={self.is_temp_enabled}, Humid={self.is_humidity_enabled}")
                self.report_state()
            else:
                print(f"[{self.device_id}]: Command received, but no state change needed.")
        except Exception as e:
            print(f"[{self.device_id}]: Error processing command: {e}")

    def report_state(self):
        state_payload = {
            "deviceId": self.device_id,
            "is_powered_on": self.is_powered_on,
            "is_temp_enabled": self.is_temp_enabled,
            "is_humidity_enabled": self.is_humidity_enabled,
            "timestamp": time.time()
        }
        # --- FIX: Use retain=True to make the broker save the last state ---
        self.client.publish(self.state_topic, json.dumps(state_payload), qos=1, retain=True)
        print(f"[{self.device_id}]: Reported state with retain=True.")

    def get_believable_telemetry(self):
        hour_of_day = time.localtime().tm_hour
        day_cycle = math.sin(math.pi * (hour_of_day - 6) / 12)
        temp_variation = (TEMP_DAY_SWING / 2) * day_cycle + random.uniform(-0.5, 0.5)
        temperature = BASE_TEMP + temp_variation
        with weather_lock:
            if is_raining:
                humidity = BASE_HUMIDITY + 25 + random.uniform(-2, 2)
            else:
                humidity = BASE_HUMIDITY - (temp_variation * 2) + random.uniform(-3, 3)
        return round(temperature, 2), round(max(0, min(100, humidity)), 2)

    def run(self):
        self.client.on_connect = self.on_connect
        self.client.on_message = self.on_message
        self.client.on_subscribe = self.on_subscribe # Add the subscribe callback
        self.client.connect(MQTT_BROKER, MQTT_PORT, 60)
        self.client.loop_start()

        while True:
            if self.is_powered_on:
                payload = { "deviceId": self.device_id, "timestamp": time.time() }
                temp, hum = self.get_believable_telemetry()
                if self.is_temp_enabled: payload["temperature"] = temp
                if self.is_humidity_enabled: payload["humidity"] = hum
                if self.is_temp_enabled or self.is_humidity_enabled:
                    self.client.publish(self.telemetry_topic, json.dumps(payload), qos=0)
                    # print(f"[{self.device_id}]: Sent {json.dumps(payload)}") # Reduce log spam
            
            time.sleep(random.randint(8, 12))

# --- Main script ---
if __name__ == "__main__":
    weather_thread = threading.Thread(target=weather_simulator, daemon=True)
    weather_thread.start()
    print("[Main]: Weather simulator started.")

    devices = [Device(f"device_{i:03d}") for i in range(1, NUM_DEVICES + 1)]
    threads = [threading.Thread(target=d.run, daemon=True) for d in devices]

    for t in threads:
        t.start()
    print(f"[Main]: Started {len(threads)} device threads.")

    try:
        while True: time.sleep(1)
    except KeyboardInterrupt:
        print("[Main]: Shutting down.")
        for d in devices:
            d.client.loop_stop()
            d.client.disconnect()