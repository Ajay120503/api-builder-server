const Team = require('../models/Team');
const User = require('../models/User');
const Api = require('../models/Api');
const { success, error, paginated } = require('../utils/sendResponse');
const { generateToken } = require('../utils/generateKey');
const crypto = require('crypto');

/**
 * @desc    Create team
 * @route   POST /api/teams
 * @access  Private
 */
exports.createTeam = async (req, res, next) => {
  try {
    const { name, description } = req.body;
    if (!name) return error(res, 'Team name is required', 400);

    const team = await Team.create({
      name,
      description: description || '',
      owner: req.user._id,
      members: [{ user: req.user._id, role: 'owner' }],
      apis: [],
    });

    return success(res, 'Team created', team, null, 201);
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    List user's teams
 * @route   GET /api/teams
 * @access  Private
 */
exports.listTeams = async (req, res, next) => {
  try {
    const teams = await Team.find({ 'members.user': req.user._id })
      .populate('owner', 'name email')
      .populate('members.user', 'name email')
      .populate('apis', 'name slug status')
      .sort({ createdAt: -1 });

    return success(res, 'Teams retrieved', teams);
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Get single team
 * @route   GET /api/teams/:id
 * @access  Private
 */
exports.getTeam = async (req, res, next) => {
  try {
    const team = await Team.findOne({
      _id: req.params.id,
      'members.user': req.user._id,
    })
      .populate('owner', 'name email')
      .populate('members.user', 'name email')
      .populate('apis', 'name slug status baseUrl');

    if (!team) return error(res, 'Team not found', 404);

    return success(res, 'Team retrieved', team);
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Invite member by email
 * @route   POST /api/teams/:id/invite
 * @access  Private
 */
exports.inviteMember = async (req, res, next) => {
  try {
    const { email, role } = req.body;
    if (!email) return error(res, 'Email is required', 400);
    if (!['editor', 'viewer'].includes(role)) {
      return error(res, 'Role must be editor or viewer', 400);
    }

    const team = await Team.findOne({ _id: req.params.id, owner: req.user._id });
    if (!team) return error(res, 'Team not found or you are not the owner', 404);

    // Check if user already exists and is already a member
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      const alreadyMember = team.members.find(
        (m) => m.user.toString() === existingUser._id.toString()
      );
      if (alreadyMember) {
        return error(res, 'User is already a team member', 409);
      }
      team.members.push({ user: existingUser._id, role });
      await team.save();
      return success(res, 'Member added', {
        teamId: team._id,
        member: { user: existingUser._id, email: existingUser.email, role },
      });
    }

    // Otherwise, create an invitation
    const token = generateToken(16);
    team.invitations.push({
      email: email.toLowerCase(),
      role,
      token,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    await team.save();

    return success(
      res,
      'Invitation created. (In production, this would send an email.)',
      {
        invitationToken: token,
        acceptUrl: `${process.env.CLIENT_URL || 'http://localhost:5173'}/teams/accept?token=${token}`,
        email,
        role,
      },
      null,
      201
    );
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Accept invitation (logged-in user)
 * @route   POST /api/teams/accept
 * @access  Private
 */
exports.acceptInvitation = async (req, res, next) => {
  try {
    const { token } = req.body;
    if (!token) return error(res, 'Token is required', 400);

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const team = await Team.findOne({
      'invitations.token': hashedToken,
      'invitations.expiresAt': { $gt: new Date() },
    });

    if (!team) return error(res, 'Invalid or expired invitation', 404);

    const invitation = team.invitations.find((i) => i.token === hashedToken);

    // Verify invitation email matches logged-in user
    if (invitation.email.toLowerCase() !== req.user.email.toLowerCase()) {
      return error(res, 'This invitation is for a different email', 403);
    }

    // Add user to members
    const alreadyMember = team.members.find(
      (m) => m.user.toString() === req.user._id.toString()
    );
    if (!alreadyMember) {
      team.members.push({ user: req.user._id, role: invitation.role });
    }

    // Remove used invitation
    team.invitations = team.invitations.filter((i) => i.token !== hashedToken);
    await team.save();

    return success(res, 'Invitation accepted', { teamId: team._id });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Update member role
 * @route   PATCH /api/teams/:id/members/:userId
 * @access  Private
 */
exports.updateMemberRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!['editor', 'viewer'].includes(role)) {
      return error(res, 'Invalid role', 400);
    }

    const team = await Team.findOne({ _id: req.params.id, owner: req.user._id });
    if (!team) return error(res, 'Team not found or you are not the owner', 404);

    const member = team.members.find((m) => m.user.toString() === req.params.userId);
    if (!member) return error(res, 'Member not found', 404);

    if (member.role === 'owner') return error(res, 'Cannot change owner role', 400);

    member.role = role;
    await team.save();

    return success(res, 'Member role updated', { userId: req.params.userId, role });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Remove member
 * @route   DELETE /api/teams/:id/members/:userId
 * @access  Private
 */
exports.removeMember = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, owner: req.user._id });
    if (!team) return error(res, 'Team not found or you are not the owner', 404);

    const member = team.members.find((m) => m.user.toString() === req.params.userId);
    if (!member) return error(res, 'Member not found', 404);
    if (member.role === 'owner') return error(res, 'Cannot remove owner', 400);

    team.members = team.members.filter((m) => m.user.toString() !== req.params.userId);
    await team.save();

    return success(res, 'Member removed', { userId: req.params.userId });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Add API to team
 * @route   POST /api/teams/:id/apis
 * @access  Private
 */
exports.addApiToTeam = async (req, res, next) => {
  try {
    const { apiId } = req.body;
    if (!apiId) return error(res, 'apiId is required', 400);

    const team = await Team.findOne({ _id: req.params.id, owner: req.user._id });
    if (!team) return error(res, 'Team not found or you are not the owner', 404);

    const api = await Api.findOne({ _id: apiId, owner: req.user._id });
    if (!api) return error(res, 'API not found or not owned by you', 404);

    if (!team.apis.find((a) => a.toString() === apiId)) {
      team.apis.push(api._id);
      await team.save();
    }

    return success(res, 'API added to team', { teamId: team._id, apiId });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Remove API from team
 * @route   DELETE /api/teams/:id/apis/:apiId
 * @access  Private
 */
exports.removeApiFromTeam = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, owner: req.user._id });
    if (!team) return error(res, 'Team not found or you are not the owner', 404);

    team.apis = team.apis.filter((a) => a.toString() !== req.params.apiId);
    await team.save();

    return success(res, 'API removed from team', { teamId: team._id, apiId: req.params.apiId });
  } catch (err) {
    next(err);
  }
};
