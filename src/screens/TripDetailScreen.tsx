import React, { useEffect, useState } from 'react';
import { Button, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList, Trip } from '../types';
import { supabase } from '../services/supabase';

type Props = NativeStackScreenProps<RootStackParamList, 'TripDetail'>;

export function TripDetailScreen({ navigation, route }: Props) {
  const [trip, setTrip] = useState<Trip | null>(null);

  useEffect(() => {
    const loadTrip = async () => {
      const { data } = await supabase.from('trips').select('*').eq('id', route.params.tripId).single();
      setTrip(data as Trip);
    };
    void loadTrip();
  }, [route.params.tripId]);

  return (
    <View style={{ flex: 1, padding: 16, gap: 10 }}>
      <Text style={{ fontSize: 20, fontWeight: 'bold' }}>{trip?.title}</Text>
      <Text>Destination: {trip?.destination}</Text>
      <Text>Budget: ${trip?.budget ?? 0}</Text>
      <Button title="Open Assistant" onPress={() => navigation.navigate('Chat', { tripId: route.params.tripId })} />
    </View>
  );
}
