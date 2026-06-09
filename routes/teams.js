const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/teamController');
const { protect } = require('../middleware/auth');

router.post('/', protect, ctrl.createTeam);
router.get('/', protect, ctrl.listTeams);
router.get('/:id', protect, ctrl.getTeam);
router.post('/:id/invite', protect, ctrl.inviteMember);
router.post('/accept', protect, ctrl.acceptInvitation);
router.patch('/:id/members/:userId', protect, ctrl.updateMemberRole);
router.delete('/:id/members/:userId', protect, ctrl.removeMember);
router.post('/:id/apis', protect, ctrl.addApiToTeam);
router.delete('/:id/apis/:apiId', protect, ctrl.removeApiFromTeam);

module.exports = router;
