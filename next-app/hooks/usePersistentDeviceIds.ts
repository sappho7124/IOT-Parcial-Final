// next-app/hooks/usePersistentDeviceIds.ts
"use client";
import { useState, useEffect, useCallback } from 'react';

const LOCAL_STORAGE_KEY = 'iot-device-ids';

export function usePersistentDeviceIds() {
  const [deviceIds, setDeviceIds] = useState<string[]>([]);

  // Load IDs from storage on initial mount
  useEffect(() => {
    try {
      const storedIds = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (storedIds) {
        setDeviceIds(JSON.parse(storedIds));
      }
    } catch (error) { console.error("Failed to load device IDs from local storage:", error); }
  }, []);

  // Save IDs to storage whenever the list changes
  const saveDeviceIds = useCallback((ids: string[]) => {
    try {
      const uniqueIds = [...new Set(ids)]; // Ensure no duplicates
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(uniqueIds));
      setDeviceIds(uniqueIds);
    } catch (error) { console.error("Failed to save device IDs to local storage:", error); }
  }, []);

  const addDeviceId = useCallback((id: string) => {
    saveDeviceIds([...deviceIds, id]);
  }, [deviceIds, saveDeviceIds]);

  const removeDeviceId = useCallback((id: string) => {
    const newIds = deviceIds.filter(dId => dId !== id);
    saveDeviceIds(newIds);
  }, [deviceIds, saveDeviceIds]);

  return { deviceIds, addDeviceId, removeDeviceId, setDeviceIds: saveDeviceIds };
}