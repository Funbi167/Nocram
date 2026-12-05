// Browser-side helper for realtime chat. NOT used by the API. Import it from the frontend once one exists
// (it only uses the public anon key; RLS decides what the signed-in user may see).
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';

export interface ChatMessageRow {
  id: string;
  group_id: string;
  user_id: string;
  content: string; // plain text: render as text, never as HTML
  created_at: string;
}

/**
 * Subscribe to new messages for a group the signed-in user belongs to.
 * `accessToken` is the Supabase access token returned by POST /api/auth/login.
 * Rows for groups the user is not a member of are never delivered (RLS: group_messages_select_members).
 */
export function subscribeToGroupMessages(opts: {
  supabaseUrl: string;
  anonKey: string;
  accessToken: string;
  groupId: string;
  onMessage: (row: ChatMessageRow) => void;
}): { channel: RealtimeChannel; unsubscribe: () => void } {
  const client = createClient(opts.supabaseUrl, opts.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  client.realtime.setAuth(opts.accessToken);
  const channel = client
    .channel(`group:${opts.groupId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'group_messages', filter: `group_id=eq.${opts.groupId}` },
      (payload) => opts.onMessage(payload.new as ChatMessageRow),
    )
    .subscribe();
  return { channel, unsubscribe: () => void client.removeChannel(channel) };
}
