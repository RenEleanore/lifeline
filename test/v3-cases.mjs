export const groupedProfile = {
  format: 'lifeline-profile/0.1',
  privacy: 'full',
  owner: { home: 'US' },
  accounts: [
    { id: 'a', platform: 'other:Example', label: 'Example', loginMethod: 'password' },
    { id: 'b', platform: 'other:Pending', label: 'Pending', loginMethod: 'password' },
    { id: 'c', platform: 'other:Legacy', label: 'Legacy', loginMethod: 'password' },
  ],
  assets: [
    { id: 'd', kind: 'device', label: 'D' },
    { id: 'x', kind: 'phone', label: 'X', device: 'd' },
    { id: 'y', kind: 'authenticator', label: 'Y' },
    { id: 'z', kind: 'device', label: 'Z' },
  ],
  links: [
    { from: 'x', to: 'a', rel: 'verifyPhone', group: '0' },
    { from: 'y', to: 'a', rel: 'twofa', group: '0' },
    { from: 'z', to: 'a', rel: 'device', group: 'Z' },
    { from: 'x', to: 'b', rel: 'loginPhone', group: 0 },
    { from: 'y', to: 'b', rel: 'twofa', group: 0, confirmation: 'unknown' },
    { from: 'z', to: 'c', rel: 'twofa' },
  ],
};

export const sharedUpstream = structuredClone(groupedProfile);
sharedUpstream.assets.find(asset => asset.id === 'z').device = 'd';

export const oldRuleCard = {
  id: 'other:Example',
  name: 'Example',
  verifiedAt: '2020-01-01',
  regions: { unsupported: ['US'] },
  strictness: { level: 5 },
  facts: [
    { id: 'example.A7', field: 'A7', machine: { canChangePhone: false } },
    { id: 'example.D1', field: 'D1', evidence: 'rumor', machine: { unsupportedCountries: ['US'] } },
  ],
};
