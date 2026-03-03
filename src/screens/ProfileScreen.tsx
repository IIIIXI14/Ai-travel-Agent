import React from 'react';
import { Button, View } from 'react-native';
import { useAuthStore } from '../store/authStore';

export function ProfileScreen() {
  const { signOut } = useAuthStore();

  return (
    <View style={{ flex: 1, padding: 16 }}>
      <Button title="Sign Out" onPress={() => void signOut()} />
    </View>
  );
}
