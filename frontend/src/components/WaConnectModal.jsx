import { useState, useEffect, useRef } from 'react';
import { Modal } from './Modal.jsx';
import { useApp } from '../context/AppContext.jsx';
import * as api from '../lib/api.js';

const POLL_INTERVAL_MS = 3000;
// O QR Code do WhatsApp expira rapidamente — busca um novo periodicamente
// enquanto a sessão não conectar, para o usuário nunca escanear um QR vencido.
const QR_REFRESH_MS = 25000;

export function WaConnectModal({ isOpen, onClose }) {
  const { toast } = useApp();
  const [status, setStatus]   = useState('idle'); // idle | connecting | open | error
  const [qrCode, setQrCode]   = useState(null);
  const [loading, setLoading] = useState(false);
  const pollRef      = useRef(null);
  const qrRefreshRef  = useRef(null);
  const hasQrRef      = useRef(false);

  function stopPolling() {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (qrRefreshRef.current) {
      clearInterval(qrRefreshRef.current);
      qrRefreshRef.current = null;
    }
  }

  async function checkStatus() {
    try {
      const data  = await api.getWhatsAppStatus();
      const state = data?.state;
      if (state === 'open') {
        setStatus('open');
        setQrCode(null);
        stopPolling();
      } else if (state === 'connecting') {
        setStatus('connecting');
        // A sessão pode levar alguns segundos para gerar o primeiro QR
        if (pollRef.current && !hasQrRef.current) fetchQr(false);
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

  async function fetchQr(showErrors = true) {
    try {
      const data = await api.connectWhatsApp();
      if (data?.state === 'open') {
        setStatus('open');
        setQrCode(null);
        stopPolling();
        return;
      }
      if (data?.base64) { setQrCode(data.base64); hasQrRef.current = true; }
      setStatus('connecting');
    } catch (e) {
      if (showErrors) toast('❌ ' + e.message);
    }
  }

  async function handleConnect() {
    setLoading(true);
    hasQrRef.current = false;
    try {
      await fetchQr();
      stopPolling();
      pollRef.current      = setInterval(checkStatus, POLL_INTERVAL_MS);
      qrRefreshRef.current  = setInterval(() => fetchQr(false), QR_REFRESH_MS);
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
            Abra o WhatsApp no celular → Aparelhos conectados → Conectar um aparelho.<br />
            O código se renova sozinho a cada {QR_REFRESH_MS / 1000}s — escaneie assim que aparecer.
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
