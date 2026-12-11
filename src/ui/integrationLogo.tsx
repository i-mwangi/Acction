import React from 'react';
import granola from './assets/integrations/granola.svg';
import hubspot from './assets/integrations/hubspot.svg';
import slack from './assets/integrations/slack.svg';

const logos = { Granola: granola, HubSpot: hubspot, Slack: slack };
export function IntegrationLogo({ name }: { name: keyof typeof logos }) {
  return <img className={`integration-logo integration-logo-${name.toLowerCase()}`} src={logos[name]} alt="" aria-hidden="true" width={16} height={16}/>;
}
