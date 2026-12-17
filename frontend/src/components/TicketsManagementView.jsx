import React from 'react';
import HelpdeskBoard from './HelpdeskBoard';

export default function TicketsManagementView({ token, currentUser }) {
  return <HelpdeskBoard token={token} currentUser={currentUser} />;
}
