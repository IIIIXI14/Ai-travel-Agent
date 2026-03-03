export type RootStackParamList = {
  Auth: undefined;
  Home: undefined;
  TripDetail: { tripId: string };
  Chat: { tripId: string };
  Profile: undefined;
};

export type MessageRole = 'user' | 'assistant';

export interface Trip {
  id: string;
  user_id: string;
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  budget: number;
  created_at: string;
}

export interface Message {
  id: string;
  user_id: string;
  role: MessageRole;
  content: string;
  created_at: string;
}
