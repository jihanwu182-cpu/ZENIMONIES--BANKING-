import React, { useState } from 'react';
import { Box, Button, Card, Chip, Divider, IconButton, Paper, Stack, TextField, Typography } from '@mui/material';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import SendIcon from '@mui/icons-material/Send';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ShieldIcon from '@mui/icons-material/Shield';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';

interface AgentAction {
  id: string;
  type: 'TRANSFER' | 'BILL_PAY' | 'RECURRING';
  recipient: string;
  amount: number;
  schedule?: string;
  riskCheck: string;
  status: 'PENDING_APPROVAL' | 'EXECUTED';
}

interface Message {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  steps?: string[];
  action?: AgentAction;
}

const PROMPTS = [
  'Send ₦25,000 to Chinedu Okafor (GTBank)',
  'Pay ₦15,000 for Abuja Electricity meter 45091827361',
  'Schedule ₦10,000 weekly allowance to Mom every Friday',
];

export default function ZeniAgentDemo() {
  const [balance, setBalance] = useState<number>(245000);
  const [input, setInput] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'init',
      sender: 'agent',
      text: 'Hello! I am ZeniAgent, your autonomous financial co-pilot. Tell me what transfer, bill payment, or recurring rule you want me to execute.',
    },
  ]);

  const evaluatePrompt = (query: string): { reply: string; steps: string[]; action?: AgentAction } => {
    const q = query.toLowerCase();
    const match = query.replace(/,/g, '').match(/(\d+)/);
    const amount = match ? parseInt(match[1], 10) : 10000;

    if (amount > balance) {
      return {
        reply: `Your NGN wallet balance (₦${balance.toLocaleString()}) is insufficient for ₦${amount.toLocaleString()}.`,
        steps: [`get_wallet_balance() -> ₦${balance.toLocaleString()}`, 'Guardrail: Insufficient funds'],
      };
    }

    if (q.includes('electricity') || q.includes('bill') || q.includes('meter')) {
      return {
        reply: 'Meter validated and wallet balance confirmed. Approve below to execute utility payment.',
        steps: ['verify_utility_meter("AEDC") -> Validated', `check_balance(₦${amount.toLocaleString()}) -> Passed`, 'Guardrail: Within daily limit'],
        action: {
          id: String(Date.now()),
          type: 'BILL_PAY',
          recipient: 'Abuja Electricity (AEDC Prepaid)',
          amount,
          riskCheck: 'Low Risk • Verified Biller',
          status: 'PENDING_APPROVAL',
        },
      };
    }

    if (q.includes('schedule') || q.includes('every') || q.includes('weekly')) {
      return {
        reply: 'Recurring transfer rule configured and beneficiary verified. Confirm below to activate.',
        steps: ['resolve_beneficiary("Mom - Access Bank") -> Verified', 'create_cron("FRIDAY_09:00") -> Ready', 'Guardrail: Approval required'],
        action: {
          id: String(Date.now()),
          type: 'RECURRING',
          recipient: 'Mom (Access Bank • 0084920192)',
          amount,
          schedule: 'Every Friday at 9:00 AM WAT',
          riskCheck: 'Trusted Beneficiary • Auto-Pause on Low Balance',
          status: 'PENDING_APPROVAL',
        },
      };
    }

    return {
      reply: 'Recipient account verified and fraud check passed. Tap Approve & Execute to complete transfer.',
      steps: ['nip_name_enquiry("GTBank") -> Chinedu Okafor', `check_balance(₦${amount.toLocaleString()}) -> Passed`, 'Guardrail: Fraud score 0.04 (Normal)'],
      action: {
        id: String(Date.now()),
        type: 'TRANSFER',
        recipient: 'Chinedu Okafor (GTBank • 0239481726)',
        amount,
        riskCheck: 'Verified NIP Account • Zero Fee',
        status: 'PENDING_APPROVAL',
      },
    };
  };

  const sendPrompt = (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text) return;
    const { reply, steps, action } = evaluatePrompt(text);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: 'user', text },
      { id: `a-${Date.now() + 1}`, sender: 'agent', text: reply, steps, action },
    ]);
    setInput('');
  };

  const executeAction = (msgId: string, amount: number) => {
    setBalance((prev) => Math.max(0, prev - amount));
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId && m.action ? { ...m, action: { ...m.action, status: 'EXECUTED' } } : m))
    );
  };

  return (
    <Box sx={{ maxWidth: 740, mx: 'auto', p: { xs: 2, md: 4 } }}>
      <Card sx={{ borderRadius: '20px', border: '1px solid #e5ebe8', boxShadow: '0 14px 40px rgba(26,61,47,0.09)', overflow: 'hidden' }}>
        <Box sx={{ background: 'linear-gradient(135deg, #063b2d 0%, #087c43 100%)', color: '#fff', p: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <SmartToyIcon sx={{ fontSize: 32 }} />
            <Box>
              <Typography variant="h6" fontWeight={800}>ZeniAgent AI Co-Pilot</Typography>
              <Typography variant="caption" sx={{ opacity: 0.9 }}>ZENIMONIES DIGITAL SERVICES LIMITED</Typography>
            </Box>
          </Stack>
          <Paper sx={{ px: 2, py: 1, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.15)', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }} elevation={0}>
            <AccountBalanceWalletIcon fontSize="small" />
            <Typography variant="body2" fontWeight={700}>Wallet: ₦{balance.toLocaleString()}</Typography>
          </Paper>
        </Box>

        <Box sx={{ p: 3, bgcolor: '#f6faf8', maxHeight: 420, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
          {messages.map((m) => (
            <Box key={m.id} sx={{ alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%' }}>
              <Paper sx={{ p: 2, borderRadius: '16px', bgcolor: m.sender === 'user' ? '#087c43' : '#fff', color: m.sender === 'user' ? '#fff' : '#172b22', border: m.sender === 'agent' ? '1px solid #e5ebe8' : 'none' }} elevation={0}>
                <Typography variant="body2">{m.text}</Typography>

                {m.steps && (
                  <Box sx={{ mt: 1.5, p: 1.25, borderRadius: '10px', bgcolor: '#effbf5', border: '1px solid #d0d9d5' }}>
                    <Typography variant="caption" fontWeight={700} sx={{ color: '#063b2d', display: 'block', mb: 0.5 }}>
                      Tool Execution &amp; Guardrails:
                    </Typography>
                    {m.steps.map((s, i) => (
                      <Typography key={i} variant="caption" sx={{ display: 'block', fontFamily: 'monospace' }}>✓ {s}</Typography>
                    ))}
                  </Box>
                )}

                {m.action && (
                  <Box sx={{ mt: 1.5, p: 2, borderRadius: '12px', border: '1px solid #087c43', bgcolor: '#fff' }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Chip size="small" label={m.action.type.replace('_', ' ')} sx={{ bgcolor: '#e8f8f0', color: '#087c43', fontWeight: 700 }} />
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <ShieldIcon sx={{ fontSize: 16, color: '#087c43' }} />
                        <Typography variant="caption" sx={{ color: '#087c43', fontWeight: 600 }}>{m.action.riskCheck}</Typography>
                      </Stack>
                    </Stack>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ mt: 1 }}>{m.action.recipient}</Typography>
                    <Typography variant="h6" fontWeight={800} sx={{ color: '#063b2d' }}>₦{m.action.amount.toLocaleString()}</Typography>
                    {m.action.schedule && <Typography variant="caption" sx={{ color: '#66756e', display: 'block' }}>Schedule: {m.action.schedule}</Typography>}
                    <Divider sx={{ my: 1.5 }} />
                    {m.action.status === 'PENDING_APPROVAL' ? (
                      <Button fullWidth variant="contained" onClick={() => executeAction(m.id, m.action!.amount)} sx={{ bgcolor: '#087c43', fontWeight: 700, textTransform: 'none', borderRadius: '10px', '&:hover': { bgcolor: '#04552f' } }}>
                        Approve &amp; Execute Transaction
                      </Button>
                    ) : (
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ color: '#087c43' }}>
                        <CheckCircleIcon fontSize="small" />
                        <Typography variant="body2" fontWeight={700}>Executed Successfully • Receipt Generated</Typography>
                      </Stack>
                    )}
                  </Box>
                )}
              </Paper>
            </Box>
          ))}
        </Box>

        <Box sx={{ px: 3, pt: 1.5, pb: 1, bgcolor: '#fff', borderTop: '1px solid #e5ebe8', display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {PROMPTS.map((p, idx) => (
            <Chip key={idx} label={p} size="small" onClick={() => sendPrompt(p)} sx={{ bgcolor: '#effbf5', color: '#063b2d', fontWeight: 600, cursor: 'pointer' }} />
          ))}
        </Box>

        <Box sx={{ p: 2, px: 3, bgcolor: '#fff', display: 'flex', gap: 1 }}>
          <TextField
            fullWidth
            size="small"
            placeholder="e.g., Send ₦25,000 to Chinedu Okafor..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sendPrompt(); } }}
          />
          <IconButton onClick={() => sendPrompt()} sx={{ bgcolor: '#087c43', color: '#fff', borderRadius: '12px', px: 2, '&:hover': { bgcolor: '#04552f' } }}>
            <SendIcon fontSize="small" />
          </IconButton>
        </Box>
      </Card>
    </Box>
  );
}
