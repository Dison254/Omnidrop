'use client';

import { useState } from 'react';
import Icon from '@/components/Icon';
import { useApp } from '@/lib/store';

export default function AdminMessagesPage() {
  const { toast } = useApp();
  const [reply, setReply] = useState('');
  const [messages, setMessages] = useState([
    { from: 'Faith W.', text: 'Can the rider call when arriving at the Ndangani gate?', time: '14 min ago', mine: false },
    { from: 'Support', text: 'Of course! I have added a note for Marcus Kamau to call you on arrival.', time: '10 min ago', mine: true },
    { from: 'Brian M.', text: 'Is the AeroBook warranty valid in Chuka?', time: '1 hr ago', mine: false },
  ]);

  const send = () => {
    if (!reply.trim()) return;
    setMessages((m) => [...m, { from: 'Support', text: reply.trim(), time: 'Just now', mine: true }]);
    setReply('');
    toast('Reply sent');
  };

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Customer Messages</h1>
          <p>Respond warmly to shoppers with order questions, delivery notes, and warranty support.</p>
        </div>
      </div>

      <div className="card panel" style={{ display: 'grid', gap: 12 }}>
        {messages.map((m, i) => (
          <div className="promo-item" key={i} style={{ marginTop: 0, background: m.mine ? 'color-mix(in srgb, var(--badge-bg) 45%, var(--card))' : 'var(--card-alt)' }}>
            <div>
              <b>{m.from} <span className="muted" style={{ fontWeight: 400, fontSize: 11 }}>· {m.time}</span></b>
              <small style={{ fontSize: 13, color: 'var(--text)' }}>{m.text}</small>
            </div>
          </div>
        ))}

        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
          <input
            className="filter-input"
            placeholder="Write a helpful reply..."
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send()}
          />
          <button type="button" className="btn" onClick={send}>
            <Icon name="chat" size={15} /> Send
          </button>
        </div>
      </div>
    </>
  );
}
