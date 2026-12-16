import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth, SignInButton } from '@clerk/react';
import { useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { MessageCircle, Send, ArrowLeft } from 'lucide-react';
import {
  getMyPublishedRides,
  getMyRequests,
  getRequestMessages,
} from '../services/api';
import { shortPlace } from '../utils/formatPlace';

const SOCKET_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export default function Messages() {
  const { isSignedIn, userId, getToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('requestId');

  const [conversations, setConversations] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [messages, setMessages] = useState([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const hasAutoSelected = useRef(false);

  const loadConversations = useCallback(async () => {
    if (!isSignedIn) return;
    try {
      setLoadingList(true);
      const token = await getToken();
      const [driverRides, sentReqs] = await Promise.all([
        getMyPublishedRides(token),
        getMyRequests(token),
      ]);

      const items = [];
      for (const ride of driverRides) {
        for (const req of ride.requests || []) {
          if (req.status === 'ACCEPTED') {
            const route = `${shortPlace(ride.origin)} → ${shortPlace(ride.destination)}`;
            const sub =
              req.pickupLabel || req.dropLabel
                ? `${shortPlace(req.pickupLabel) || '?'} → ${shortPlace(req.dropLabel) || '?'}`
                : null;
            items.push({
              id: req.id,
              peerName: req.riderName || 'Passenger',
              peerAvatar: req.riderAvatar || null,
              roleLabel: 'Passenger',
              route,
              subRoute: sub,
            });
          }
        }
      }

      for (const req of sentReqs) {
        if (req.status === 'ACCEPTED') {
          const route = `${shortPlace(req.ride?.origin)} → ${shortPlace(req.ride?.destination)}`;
          const sub =
            req.pickupLabel || req.dropLabel
              ? `${shortPlace(req.pickupLabel) || '?'} → ${shortPlace(req.dropLabel) || '?'}`
              : null;
          items.push({
            id: req.id,
            peerName: req.ride?.driverName || 'Driver',
            peerAvatar: req.ride?.driverAvatar || null,
            roleLabel: 'Driver',
            route,
            subRoute: sub,
          });
        }
      }

      setConversations(items);
      if (
        !hasAutoSelected.current &&
        !selectedId &&
        items.length > 0 &&
        window.innerWidth >= 768
      ) {
        hasAutoSelected.current = true;
        setSearchParams({ requestId: items[0].id }, { replace: true });
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not load conversations');
    } finally {
      setLoadingList(false);
    }
  }, [isSignedIn, getToken, selectedId, setSearchParams]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Connect Socket.IO once when signed in
  useEffect(() => {
    if (!isSignedIn) return;
    let active = true;
    let socket = null;

    async function connectSocket() {
      const token = await getToken();
      if (!active) return;
      socket = io(SOCKET_URL, { auth: { token } });
      socketRef.current = socket;

      socket.on('connect_error', (err) => {
        if (active) setError(err.message || 'Socket connection failed');
      });

      socket.on('new_message', (msg) => {
        if (!active) return;
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
      });
    }

    connectSocket();

    return () => {
      active = false;
      socket?.disconnect();
      socketRef.current = null;
    };
  }, [isSignedIn, getToken]);

  // Load history & join room whenever selected conversation changes
  useEffect(() => {
    if (!isSignedIn || !selectedId) {
      setMessages([]);
      return;
    }

    let active = true;

    async function openRoom() {
      setError('');
      try {
        setLoadingChat(true);
        const token = await getToken();
        const history = await getRequestMessages(selectedId, token);
        if (!active) return;
        setMessages(history);

        if (socketRef.current?.connected) {
          socketRef.current.emit('join_chat', selectedId, (ack) => {
            if (active && ack?.error) setError(ack.error);
          });
        } else {
          socketRef.current?.once('connect', () => {
            socketRef.current?.emit('join_chat', selectedId, (ack) => {
              if (active && ack?.error) setError(ack.error);
            });
          });
        }
      } catch (err) {
        if (active) {
          setError(err.response?.data?.error || err.message || 'Could not load messages');
        }
      } finally {
        if (active) setLoadingChat(false);
      }
    }

    openRoom();

    return () => {
      active = false;
    };
  }, [isSignedIn, selectedId, getToken]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleSend(e) {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || !selectedId || !socketRef.current || sending) return;

    setError('');
    setSending(true);
    socketRef.current.emit('send_message', { requestId: selectedId, body: clean }, (ack) => {
      setSending(false);
      if (ack?.error) {
        setError(ack.error);
      } else {
        setText('');
      }
    });
  }

  if (!isSignedIn) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Sign in to open your messages</h1>
        <SignInButton mode="modal">
          <button className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-4 py-2 rounded-lg cursor-pointer">
            Sign In
          </button>
        </SignInButton>
      </div>
    );
  }

  const activeConv = conversations.find((c) => c.id === selectedId) || null;

  return (
    <div className="fixed inset-x-0 top-14 bottom-14 md:static md:max-w-5xl md:mx-auto md:px-4 md:py-6 animate-fade-in">
      <div className="bg-white border-0 md:border border-slate-200/90 rounded-none md:rounded-2xl md:shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-3 h-full md:h-[78vh]">
        {/* Left pane: Accepted ride conversations (hidden on mobile when a chat is open) */}
        <div
          className={`border-r border-slate-200 flex-col bg-white overflow-hidden ${
            selectedId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h1 className="font-bold text-slate-900 text-sm">Ride Chats</h1>
            <span className="text-xs font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">
              {conversations.length} active
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingList ? (
              <div className="p-4 text-xs text-slate-500">Loading chats...</div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No accepted rides yet. Chat unlocks once a ride request is accepted.
              </div>
            ) : (
              conversations.map((c) => {
                const isActive = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSearchParams({ requestId: c.id })}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      isActive ? 'bg-teal-50/80 border-l-2 border-l-teal-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    {c.peerAvatar ? (
                      <img
                        src={c.peerAvatar}
                        alt={c.peerName}
                        className="w-9 h-9 rounded-full object-cover shrink-0 mt-0.5"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-teal-100 text-teal-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        {c.peerName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs text-slate-900 truncate">
                          {c.peerName}
                        </span>
                        <span className="text-[10px] font-medium text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded shrink-0">
                          {c.roleLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 truncate mt-0.5">{c.route}</div>
                      {c.subRoute && (
                        <div className="text-[10px] text-teal-600 font-medium truncate mt-0.5">
                          Pickup: {c.subRoute}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right pane: WhatsApp-style chat area (full screen on mobile when selected) */}
        <div
          className={`md:col-span-2 flex-col bg-slate-50 overflow-hidden ${
            selectedId ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-sm gap-2 p-6">
              <MessageCircle className="w-8 h-8 text-slate-300" />
              <span>Select an accepted ride conversation to start chatting</span>
            </div>
          ) : (
            <>
              <div className="px-3 sm:px-4 py-3 bg-white border-b border-slate-200 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSearchParams({})}
                  className="md:hidden p-1.5 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                {activeConv.peerAvatar ? (
                  <img
                    src={activeConv.peerAvatar}
                    alt={activeConv.peerName}
                    className="w-9 h-9 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-teal-100 text-teal-700 font-bold text-xs flex items-center justify-center">
                    {activeConv.peerName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">{activeConv.peerName}</div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                    <span className="truncate">{activeConv.route}</span>
                    {activeConv.subRoute && (
                      <span className="text-[11px] font-medium bg-teal-50 text-teal-700 border border-teal-200 px-2 py-0.5 rounded-full">
                        Pickup: {activeConv.subRoute}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {error && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
                    {error}
                  </div>
                )}

                {loadingChat ? (
                  <div className="text-xs text-slate-500 text-center py-8">Loading messages...</div>
                ) : messages.length === 0 ? (
                  <div className="text-xs text-slate-400 text-center py-8">
                    No messages yet. Say hi and coordinate your pickup spot!
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === userId;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col animate-scale-up ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs shadow-xs ${
                            isMine
                              ? 'bg-teal-600 text-white rounded-br-sm'
                              : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                          }`}
                        >
                          <div>{m.body}</div>
                        </div>
                        <span className="text-[10px] text-slate-400 mt-0.5 px-1">
                          {new Date(m.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-3 bg-white border-t border-slate-200 flex gap-2"
              >
                <input
                  type="text"
                  placeholder="Type a message..."
                  maxLength={1000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="flex-1 border border-slate-300 rounded-full px-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  className="inline-flex items-center gap-1.5 bg-teal-600 hover:bg-teal-700 active:scale-[0.98] disabled:opacity-60 text-white text-xs font-semibold px-4 py-2 rounded-full transition-all cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
