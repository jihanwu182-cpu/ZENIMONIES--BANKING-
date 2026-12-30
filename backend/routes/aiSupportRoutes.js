const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware'); // Match exact filename in backend/middleware/
const { handleAiDiagnose } = require('../controllers/aiSupportController');

router.post('/diagnose', authMiddleware, handleAiDiagnose);

module.exports = router;
