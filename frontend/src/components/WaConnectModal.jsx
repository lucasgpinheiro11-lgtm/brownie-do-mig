import { useState, useEffect, useRef } from 'react';
import { Modal } from './Modal.jsx';
import { useApp } from '../context/AppContext.jsx';
import * as api from '../lib/api.js';

const POLL_INTERVAL_MS = 3000;

export function WaConnectModal({ isOpen, onClose }) {
  const { toast } = useApp();
  const [status, setStatus]   = useState('idle'); // idle | connecting | open | error
  const [qrCode, setQrCode]   = useState(null);
  const [loading, setLoading] = useState(false);
  const pollRef = useRef(null);

  function stopPolling() {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  async function checkStatus() {
    try {
      const data  = await api.getWhatsAppStatus();
      const state = data?.instance?.state;
      if (state === 'open') {
        setStatus('open');
        setQrCode(null);
        stopPolling();
      } else if (state === 'connecting') {
        setStatus('connecting');
      } else {
        setStatus('idle');
      }
    } catch {
      setStatus('idle');
    }
  }

  useEffect(() => {
    if (isOpen) checkStatus();
    return stopPolling;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  async function handleConnect() {
    setLoading(true);
    try {
      const data   = await api.connectWhatsApp();
      const base64 = data?.qrcode?.base64 || data?.base64;
      if (base64) setQrCode(base64);
      setStatus('connecting');
      stopPolling();
      pollRef.current = setInterval(checkStatus, POLL_INTERVAL_MS);
    } catch (e) {
      toast('❌ ' + e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);
    try {
      await api.logoutWhatsApp();
      toast('✅ WhatsApp desconectado');
    } catch (e) {
      toast('❌ ' + e.message);
    } finally {
      setStatus('idle');
      setQrCode(null);
      stopPolling();
      setLoading(false);
    }
  }

  const STATUS_LABEL = {
    idle:       '⚪ Desconectado',
    connecting: '🟡 Aguardando leitura do QR Code',
    open:       '🟢 Conectado',
    error:      '🔴 Erro',
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="📲 Conectar WhatsApp"
      maxWidth="420px"
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>Fechar</button>
          {status === 'open' ? (
            <button className="btn btn-red" disabled={loading} onClick={handleLogout}>
              🔌 Desconectar
            </button>
          ) : (
            <button className="btn btn-green" disabled={loading} onClick={handleConnect}>
              {loading ? 'Gerando...' : '📷 Gerar QR Code'}
            </button>
          )}
        </>
      }
    >
      <div className="fg">
        <label className="fl">Status da instância</label>
        <div style={{ fontWeight: 600 }}>{STATUS_LABEL[status] || status}</div>
      </div>

      {qrCode && status !== 'open' && (
        <div style={{ textAlign: 'center', marginTop: 8 }}>
          <img
            src={qrCode}
            alt="QR Code do WhatsApp"
            width={240}
            height={240}
            style={{ borderRadius: 'var(--rs)', border: '1px solid var(--cd)' }}
          />
          <p style={{ fontSize: 11, color: 'var(--tm)', marginTop: 8 }}>
            Abra o WhatsApp no celular → Aparelhos conectados → Conectar um aparelho
          </p>
        </div>
      )}

      {status === 'open' && (
        <div style={{ background: 'var(--cd)', borderRadius: 'var(--rs)', padding: 11, fontSize: 11, color: 'var(--tm)', lineHeight: 1.7 }}>
          <strong>✅ Tudo certo!</strong> O número está conectado e pronto para enviar/receber mensagens automaticamente.
        </div>
      )}
    </Modal>
  );
}
