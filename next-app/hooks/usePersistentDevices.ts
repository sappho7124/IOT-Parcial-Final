// next-app/hooks/usePersistentDevices.ts
"use client";
import { useState, useEffect } from 'react';
import { Device } from '../components/DeviceListItem'; // We will re-export this type

// The key we'll use to save data in the browser's Local Storage
const LOCAL_STORAGE_KEY = 'iot-devices-list';

export function usePersistentDevices() {
  const [devices, setDevices] = useState<Device[]>([]);

  // Effect 1: Load devices from Local Storage on initial component mount
  useEffect(() => {
    try {
      const storedDevices = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (storedDevices) {
        setDevices(JSON.parse(storedDevices));
      }
    } catch (error) {
      console.error("Failed to load devices from local storage:", error);
    }
  }, []); // Empty array means this runs only once at the start

  // Effect 2: Save devices to Local Storage whenever the list changes
  useEffect(() => {
    // We don't want to save the initial empty array
    if (devices.length > 0) {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(devices));
      } catch (error) {
        console.error("Failed to save devices to local storage:", error);
      }
    }
  }, [devices]); // This runs every time the `devices` state is updated

  return { devices, setDevices };
}