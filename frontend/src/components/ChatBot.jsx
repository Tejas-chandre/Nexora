import { useEffect, useMemo, useRef, useState } from 'react';
import { http, getStoredUser } from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  Bot, X, Mic, Volume2, VolumeX, Send, Trash2, Loader2, ThumbsUp, ThumbsDown, Brain,
} from 'lucide-react';

const SUGGESTIONS = [
  'How do I list a spare part on Nexora?',
  'How does the nearby parts search work?',
  'What happens after I reserve a part?',
];

const STATUS_LABEL = {
  idle: 'Ready',
  listening: 'Listening',
  processing: 'Processing',
  speaking: 'Speaking',
};

export default function ChatBot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [voiceState, setVoiceState] = useState('idle');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [selectedVoice, setSelectedVoice] = useState(null);

  const [streamingId, setStreamingId] = useState(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [memories, setMemories] = useState([]);
  const [note, setNote] = useState('');

  const voiceSupported = useMemo(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    [],
  );
  const micSupported = useMemo(
    () =>
      typeof window !== 'undefined' &&
      !!(window.SpeechRecognition || window.webkitSpeechRecognition),
    [],
  );
  const { user } = useAuth();
  const authUser = user || getStoredUser();

  const messagesRef = useRef([]);
  const voiceEnabledRef = useRef(voiceEnabled);
  const selectedVoiceRef = useRef(null);
  const finalTranscriptRef = useRef('');
  const recognitionRef = useRef(null);
  const scrollRef = useRef(null);
  const busyRef = useRef(false);

  useEffect(() => { voiceEnabledRef.current = voiceEnabled; }, [voiceEnabled]);
  useEffect(() => { selectedVoiceRef.current = selectedVoice; }, [selectedVoice]);

  function setMsgs(next) {
    messagesRef.current = next;
    setMessages(next);
  }

  function patchMsg(id, fn) {
    const next = messagesRef.current.map((m) => (m.id === id ? fn(m) : m));
    messagesRef.current = next;
    setMessages(next);
  }

  // Load available TTS voices.
  useEffect(() => {
    if (!voiceSupported) return undefined;
    const pick = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length) {
        const en = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en')) || voices[0];
        setSelectedVoice(en);
      }
    };
    pick();
    window.speechSynthesis.addEventListener('voiceschanged', pick);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', pick);
  }, [voiceSupported]);

  // Keep the transcript pinned to the newest message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading, open]);

  const stopSpeaking = () => {
    try {
      if (voiceSupported) window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
    setVoiceState('idle');
  };

  const speak = (text) => {
    if (!voiceSupported || !voiceEnabledRef.current) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = selectedVoiceRef.current;
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      }
      u.onstart = () => setVoiceState('speaking');
      u.onend = () => setVoiceState('idle');
      u.onerror = () => setVoiceState('idle');
      synth.speak(u);
    } catch {
      setVoiceState('idle');
    }
  };

  const sendText = async (rawText) => {
    const text = String(rawText || '').trim();
    if (!text || loading || busyRef.current) return;
    setInput('');
    setError('');
    const nextUser = [...messagesRef.current, { role: 'user', content: text }];
    setMsgs(nextUser);
    setLoading(true);
    setVoiceState('processing');
    busyRef.current = true;
    const id = `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setStreamingId(id);
    setMsgs([...nextUser, { role: 'assistant', id, content: '' }]);
    const clean = nextUser.map(({ role, content }) => ({ role, content }));
    try {
      let full;
      try {
        full = await http.stream('/api/chat/stream', { messages: clean }, {
          onDelta: (d) => patchMsg(id, (m) => ({ ...m, content: m.content + d })),
        });
      } catch (sseErr) {
        if (sseErr && sseErr.status === 404) {
          // Fall back to the non-streaming route on older backends.
          const d = await http.post('/api/chat', { messages: clean });
          full = (d && d.reply) || '';
        } else {
          throw sseErr;
        }
      }
      const reply = full || "Sorry, I couldn't answer that.";
      patchMsg(id, (m) => ({ ...m, content: m.content || reply }));
      speak(reply);
    } catch (err) {
      patchMsg(id, (m) => (
        { ...m, content: m.content || 'Sorry, I could not reach the assistant just now. Please try again.' }
      ));
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      busyRef.current = false;
      setStreamingId(null);
      setLoading(false);
      if (voiceState !== 'listening') setVoiceState('idle');
    }
  };

  const sendFeedback = async (index, helpful) => {
    const list = messagesRef.current;
    const m = list[index];
    if (!m || !m.content || m.feedback) return;
    const question = (list[index - 1] && list[index - 1].content) || '';
    try {
      await http.post('/api/chat/feedback', { question, answer: m.content, helpful });
      setMsgs(list.map((msg, i) => (
        i === index ? { ...msg, feedback: helpful ? 'helpful' : 'unhelpful' } : msg
      )));
    } catch {
      /* feedback is best-effort; ignore */
    }
  };

  const loadMemories = async () => {
    try {
      const d = await http.get('/api/chat/memory');
      setMemories(d.memory || []);
    } catch {
      setMemories([]);
    }
  };

  const togglePrivacy = () => {
    const next = !privacyOpen;
    setPrivacyOpen(next);
    if (next) loadMemories();
  };

  const saveMemoryNote = async () => {
    const content = note.trim();
    if (!content) return;
    try {
      await http.post('/api/chat/memory', { content, kind: 'fact' });
      setNote('');
      await loadMemories();
    } catch (err) {
      setError(err.message || 'Could not save the note.');
    }
  };

  const deleteMyData = async () => {
    if (!window.confirm('Delete your saved chat history and memories? This cannot be undone.')) return;
    try {
      await http.del('/api/chat/memory');
      setMemories([]);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not delete your data.');
    }
  };

  const toggleMic = () => {
    if (!micSupported) return;
    if (voiceState === 'listening') {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      setVoiceState('idle');
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = 'en-US';
    rec.continuous = false;
    rec.interimResults = true;
    finalTranscriptRef.current = '';

    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const r = e.results[i];
        if (r.isFinal) finalTranscriptRef.current += r[0].transcript;
        else interim += r[0].transcript;
      }
      setInput(`${finalTranscriptRef.current} ${interim}`.trim());
    };
    rec.onend = () => {
      const t = finalTranscriptRef.current.trim();
      finalTranscriptRef.current = '';
      setVoiceState('idle');
      if (t) sendText(t);
    };
    rec.onerror = (e) => {
      finalTranscriptRef.current = '';
      setVoiceState('idle');
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setError('Microphone access was blocked. Allow mic permission and try again.');
      } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
        setError(`Voice input failed (${e.error}). You can type your question instead.`);
      }
    };

    recognitionRef.current = rec;
    setVoiceState('listening');
    try {
      rec.start();
    } catch {
      setVoiceState('idle');
    }
  };

  const clearChat = () => {
    setMsgs([]);
    setInput('');
    setError('');
    stopSpeaking();
  };

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendText(input);
    }
  };

  const stopMicOnClose = () => {
    if (voiceState === 'listening') {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      setVoiceState('idle');
    }
    stopSpeaking();
  };

  const togglePanel = () => {
    if (open) stopMicOnClose();
    setOpen((o) => !o);
  };

  const statusClass =
    voiceState === 'listening'
      ? 'is-listening'
      : voiceState === 'processing'
        ? 'is-processing'
        : voiceState === 'speaking'
          ? 'is-speaking'
          : '';

  return (
    <>
      {open && (
        <div className="chatbot-panel" role="dialog" aria-label="Nexora assistant">
          <header className="chatbot-panel__header">
            <div className="chatbot-panel__title">
              <Bot size={18} aria-hidden="true" />
              <span>NEXORA ASSISTANT</span>
            </div>
            <div className="chatbot-panel__tools">
              {authUser && (
                <button
                  type="button"
                  className={`chatbot-icon ${privacyOpen ? 'is-active' : ''}`}
                  onClick={togglePrivacy}
                  title="My memory & privacy"
                  aria-label="My memory and privacy"
                  aria-expanded={privacyOpen}
                >
                  <Brain size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="chatbot-icon"
                onClick={clearChat}
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="chatbot-icon"
                onClick={() => setOpen(false)}
                title="Close"
                aria-label="Close assistant"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className={`chatbot-status ${statusClass}`}>
            <span className="chatbot-status__dot" aria-hidden="true" />
            <span>{STATUS_LABEL[voiceState]}</span>
          </div>

          <div className="chatbot-panel__messages" ref={scrollRef}>
            {messages.length === 0 && !loading && (
              <div className="chatbot-empty">
                <p>Ask me anything about listing parts, finding nearby stock, or reserving.</p>
                <div className="chatbot-chips">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" className="chatbot-chip" onClick={() => sendText(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={`chatbot-msg chatbot-msg--${m.role}`}>
                {m.role === 'assistant' && m.id === streamingId && !m.content ? (
                  <span className="chatbot-think" aria-label="Assistant is typing">
                    <Loader2 size={16} className="chatbot-spin" aria-hidden="true" />
                  </span>
                ) : (
                  <p>{m.content}</p>
                )}
                {m.role === 'assistant' && m.content && m.id !== streamingId && (
                  <div className="chatbot-feedback">
                    {m.feedback ? (
                      <span className="chatbot-feedback__done">Thank you â€” noted.</span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="chatbot-feedback__btn"
                          onClick={() => sendFeedback(i, true)}
                          aria-label="Mark as helpful"
                        >
                          <ThumbsUp size={12} aria-hidden="true" /> Helpful
                        </button>
                        <button
                          type="button"
                          className="chatbot-feedback__btn"
                          onClick={() => sendFeedback(i, false)}
                          aria-label="Mark as not helpful"
                        >
                          <ThumbsDown size={12} aria-hidden="true" /> Not helpful
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}

            {error && <div className="chatbot-error">{error}</div>}
          </div>

          {authUser && privacyOpen && (
            <div className="chatbot-privacy">
              <div className="chatbot-privacy__head">
                <span>MY MEMORY</span>
                <button type="button" className="chatbot-privacy__delete" onClick={deleteMyData}>
                  <Trash2 size={12} aria-hidden="true" /> Delete my data
                </button>
              </div>
              {memories.length === 0 ? (
                <p className="chatbot-privacy__empty">Nothing stored yet.</p>
              ) : (
                <ul className="chatbot-privacy__list">
                  {memories.map((mm) => (
                    <li key={mm.id}>
                      <em>{mm.kind}</em>
                      <span>{mm.content}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="chatbot-privacy__row">
                <input
                  className="chatbot-privacy__input"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveMemoryNote();
                  }}
                  maxLength={200}
                  placeholder="Note to remember, e.g. â€œI work with hydraulic pumpsâ€"
                  aria-label="Note to remember"
                />
                <button
                  type="button"
                  className="chatbot-privacy__save"
                  onClick={saveMemoryNote}
                  disabled={!note.trim()}
                >
                  Save
                </button>
              </div>
            </div>
          )}

          <footer className="chatbot-panel__footer">
            <button
              type="button"
              className={`chatbot-icon chatbot-mic-toggle ${voiceState === 'listening' ? 'is-active' : ''}`}
              onClick={toggleMic}
              disabled={!micSupported}
              title={micSupported ? 'Voice input' : 'Voice input not supported in this browser'}
              aria-label={voiceState === 'listening' ? 'Stop listening' : 'Start voice input'}
            >
              <Mic size={18} aria-hidden="true" />
            </button>
            <input
              className="chatbot-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              placeholder="Type a question or tap the micâ€¦"
              aria-label="Message the assistant"
              disabled={loading}
            />
            <button
              type="button"
              className="chatbot-send"
              onClick={() => sendText(input)}
              disabled={loading || !input.trim()}
              aria-label="Send"
            >
              <Send size={16} aria-hidden="true" />
            </button>
            {voiceSupported && (
              <button
                type="button"
                className={`chatbot-icon ${voiceEnabled ? '' : 'is-muted'}`}
                onClick={() => {
                  setVoiceEnabled((v) => {
                    const nv = !v;
                    if (!nv) stopSpeaking();
                    return nv;
                  });
                }}
                title={voiceEnabled ? 'Mute spoken replies' : 'Unmute spoken replies'}
                aria-label={voiceEnabled ? 'Mute spoken replies' : 'Unmute spoken replies'}
              >
                {voiceEnabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
              </button>
            )}
          </footer>
        </div>
      )}

      <button
        type="button"
        className={`chatbot-fab ${open ? 'is-open' : ''}`}
        onClick={togglePanel}
        aria-label={open ? 'Close assistant' : 'Open assistant'}
        aria-expanded={open}
      >
        {open ? <X size={20} aria-hidden="true" /> : <Bot size={24} aria-hidden="true" />}
      </button>
    </>
  );
}

