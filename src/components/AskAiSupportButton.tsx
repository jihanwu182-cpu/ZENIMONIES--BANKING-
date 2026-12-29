import React, { useState } from 'react';
import axios from 'axios';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';

interface AskAiSupportButtonProps {
  defaultReference?: string;
  apiBaseUrl?: string;
  buttonLabel?: string;
}

interface DiagnosisResponse {
  success: boolean;
  title?: string;
  diagnosis: string;
  nextStep: string;
  escalateToHuman?: boolean;
  transaction?: {
    reference: string;
    type: string;
    amount: string | number;
    currency: string;
    status: string;
    recipientName?: string | null;
    recipientBank?: string | null;
  } | null;
}

export const AskAiSupportButton: React.FC<AskAiSupportButtonProps> = ({
  defaultReference = '',
  apiBaseUrl = process.env.REACT_APP_API_URL || '',
  buttonLabel = 'Ask AI Assistant',
}) => {
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState(defaultReference);
  const [userMessage, setUserMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosisResponse | null>(null);

  const handleOpen = () => {
    setReference(defaultReference);
    setError(null);
    setResult(null);
    setOpen(true);
  };

  const handleClose = () => {
    if (!loading) setOpen(false);
  };

  const handleDiagnose = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const token =
        localStorage.getItem('token') ||
        localStorage.getItem('authToken') ||
        sessionStorage.getItem('token');

      const { data } = await axios.post<DiagnosisResponse>(
        `${apiBaseUrl}/api/ai-support/diagnose`,
        {
          transactionReference: reference.trim() || undefined,
          userMessage: userMessage.trim() || undefined,
        },
        {
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );

      setResult(data);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        'Unable to run AI check right now. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button
        variant="contained"
        startIcon={<AutoAwesomeIcon />}
        onClick={handleOpen}
        sx={{ textTransform: 'none', borderRadius: 2 }}
      >
        {buttonLabel}
      </Button>

      <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <AutoAwesomeIcon color="primary" />
          <span>Zenimonies AI Payment Assistant</span>
        </DialogTitle>

        <form onSubmit={handleDiagnose}>
          <DialogContent dividers>
            <Stack spacing={2.5}>
              <Typography variant="body2" color="text.secondary">
                Enter a transaction reference or describe what happened. Leave the
                reference blank to automatically check your latest transaction.
              </Typography>

              <TextField
                label="Transaction Reference (Optional)"
                placeholder="e.g. ZEN-20261230-XXXX"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                fullWidth
                size="small"
              />

              <TextField
                label="What issue are you having?"
                placeholder="e.g. My bank transfer is still pending / Airtime not received"
                value={userMessage}
                onChange={(e) => setUserMessage(e.target.value)}
                multiline
                rows={2}
                fullWidth
              />

              {error && <Alert severity="error">{error}</Alert>}

              {result && (
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2,
                    bgcolor: 'action.hover',
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Stack spacing={1.25}>
                    <Box
                      sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 1,
                      }}
                    >
                      <Typography variant="subtitle1" fontWeight={700}>
                        {result.title || 'AI Payment Diagnosis'}
                      </Typography>
                      {result.transaction?.status && (
                        <Chip
                          size="small"
                          color={
                            result.transaction.status.toUpperCase() === 'SUCCESS'
                              ? 'success'
                              : 'warning'
                          }
                          label={`Status: ${result.transaction.status}`}
                        />
                      )}
                    </Box>

                    {result.transaction && (
                      <Typography variant="caption" color="text.secondary">
                        Ref: {result.transaction.reference} •{' '}
                        {result.transaction.currency || '₦'}
                        {result.transaction.amount} ({result.transaction.type})
                      </Typography>
                    )}

                    <Typography variant="body2">{result.diagnosis}</Typography>

                    <Alert
                      icon={<CheckCircleOutlineIcon fontSize="inherit" />}
                      severity={result.escalateToHuman ? 'warning' : 'info'}
                    >
                      <strong>Next Step:</strong> {result.nextStep}
                    </Alert>
                  </Stack>
                </Box>
              )}
            </Stack>
          </DialogContent>

          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={handleClose} disabled={loading}>
              Close
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={loading}
              startIcon={
                loading ? <CircularProgress size={16} color="inherit" /> : <AutoAwesomeIcon />
              }
            >
              {loading ? 'Checking...' : 'Check with AI'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
};

export default AskAiSupportButton;
