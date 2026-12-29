const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { handleAiDiagnose } = require('../controllers/aiSupportController');

// Protected by your JWT + 5-minute session lock middleware
router.post('/diagnose', authMiddleware, handleAiDiagnose);

module.exports = router;
