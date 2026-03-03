import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList, Message } from '../types';
import { supabase } from '../services/supabase';
import { sendChat } from '../services/chatService';

type Props = NativeStackScreenProps<RootStackParamList, 'Chat'>;

export function ChatScreen({ route }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadMessages = async () => {
      const { data } = await supabase.from('messages').select('*').order('created_at', { ascending: true }).limit(30);
      setMessages((data as Message[]) ?? []);
    };
    void loadMessages();
  }, []);

  const onSend = async () => {
    const content = input.trim();
    if (!content || loading) return;

    setError(null);
    setInput('');
    const optimistic: Message = {
      id: `temp-${Date.now()}`,
      user_id: 'local',
      role: 'user',
      content,
      created_at: new Date().toISOString()
    };
    setMessages((prev) => [...prev, optimistic]);
    setLoading(true);

    try {
      const result = await sendChat(content, route.params.tripId);
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          user_id: 'assistant',
          role: 'assistant',
          content: result.reply,
          created_at: new Date().toISOString()
        }
      ]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, padding: 12 }}>
      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={{
            alignSelf: item.role === 'user' ? 'flex-end' : 'flex-start',
            backgroundColor: item.role === 'user' ? '#dbeafe' : '#f3f4f6',
            padding: 10,
            marginVertical: 6,
            borderRadius: 8,
            maxWidth: '80%'
          }}>
            <Text>{item.content}</Text>
          </View>
        )}
      />

      {loading && <ActivityIndicator />}
      {error && <Text style={{ color: 'red' }}>{error}</Text>}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask about your trip"
          style={{ borderWidth: 1, flex: 1, padding: 10, borderRadius: 8 }}
        />
        <TouchableOpacity onPress={onSend} style={{ backgroundColor: '#2563eb', justifyContent: 'center', paddingHorizontal: 14, borderRadius: 8 }}>
          <Text style={{ color: 'white' }}>Send</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
