import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext.jsx';
import { useMode } from '../context/ModeContext.jsx';
import { ROLES, getInvite, joinWithInvite } from '../lib/collab.js';
import { LogoMark } from '../components/ui/Logo.jsx';

export default function Join() {
  const { token } = useParams();
  const { user, loading, openAuth } = useAuth();
  const { setMode } = useMode();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(undefined);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!user || user.isDemo) return;
    getInvite(token)
      .then((inv) => {
        setInvite(inv);
        if (inv?.projectMode) setMode(inv.projectMode);
      })
      .catch(() => setInvite(null));
  }, [user, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = async () => {
    setJoining(true);
    try {
      await joinWithInvite(user, invite);
      toast.success(`You joined “${invite.projectTitle}”`);
      navigate(`/workspace/${invite.projectId}`);
    } catch (e) {
      console.error(e);
      toast.error('This link no longer works. Ask for a new one.');
      setJoining(false);
    }
  };

  let body;
  if (loading) body = <Loader2 className="mx-auto h-5 w-5 animate-spin text-ink-3" />;
  else if (!user) {
    body = (
      <>
        <p className="text-ink-2">Sign in to accept this invitation.</p>
        <button onClick={() => openAuth({ reason: 'Sign in to join the project you were invited to.' })} className="btn-primary mt-6">Sign in</button>
      </>
    );
  } else if (user.isDemo) {
    body = <p className="text-ink-2">Invitations need a real account. Sign out of the demo session and sign in with Google or email.</p>;
  } else if (invite === undefined) body = <Loader2 className="mx-auto h-5 w-5 animate-spin text-ink-3" />;
  else if (!invite || invite.revoked) {
    body = <p className="text-ink-2">This invitation link isn’t valid any more. Ask whoever sent it for a new one.</p>;
  } else {
    body = (
      <>
        <p className="text-ink-2"><b className="font-medium text-ink">{invite.inviterName}</b> invited you to</p>
        <p className="display mt-2 text-3xl">{invite.projectTitle}</p>
        <p className="mt-3 inline-flex rounded-full bg-sunken px-3 py-1 text-sm">as {ROLES[invite.role]?.label.toLowerCase()} — {ROLES[invite.role]?.blurb.toLowerCase()}</p>
        <div className="mt-8"><button onClick={join} disabled={joining} className="btn-primary px-6 py-3">{joining && <Loader2 className="h-4 w-4 animate-spin" />} Join project</button></div>
      </>
    );
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-6 py-16 text-center">
      <LogoMark className="h-10 w-10" />
      <p className="eyebrow mt-6">Invitation</p>
      <div className="mt-4 w-full">{body}</div>
      <Link to="/" className="mt-10 text-sm text-ink-3 hover:text-ink">Back to the site</Link>
    </div>
  );
}
