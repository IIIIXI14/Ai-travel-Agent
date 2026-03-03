import React, { useEffect, useState } from 'react';
import { Button, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList, Trip } from '../types';
import { supabase } from '../services/supabase';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export function HomeScreen({ navigation }: Props) {
  const [trips, setTrips] = useState<Trip[]>([]);

  useEffect(() => {
    const loadTrips = async () => {
      const { data } = await supabase.from('trips').select('*').order('created_at', { ascending: false });
      setTrips((data as Trip[]) ?? []);
    };
    void loadTrips();
  }, []);

  return (
    <View style={{ flex: 1, padding: 16 }}>
      <Button title="Profile" onPress={() => navigation.navigate('Profile')} />
      <FlatList
        data={trips}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => navigation.navigate('TripDetail', { tripId: item.id })} style={{ padding: 14, borderWidth: 1, marginVertical: 6 }}>
            <Text>{item.title}</Text>
            <Text>{item.destination}</Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
