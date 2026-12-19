export const programExamples = [
  {
    id: 'club-sports',
    audience: 'Club sports',
    benefits: [
      { icon: 'signup', title: 'Tryout registration', body: 'Families can sign up for the right age group.' },
      { icon: 'calendar', title: 'Practice schedules', body: 'Players can check practice times and field numbers.' },
      { icon: 'email', title: 'Team emails', body: 'Coaches can email the whole team when rain changes plans.' },
    ],
  },
  {
    id: 'yoga',
    audience: 'Independent yoga instructors',
    benefits: [
      { icon: 'calendar', title: 'Class schedules', body: 'Students can check class times, duration and studio location.' },
      { icon: 'signup', title: 'Class registration', body: 'Clients can sign up for a private lesson or group class.' },
      { icon: 'payment', title: 'Class payments', body: 'Students can pay online when they register.' },
    ],
  },
  {
    id: 'esports',
    audience: 'Esports clubs',
    benefits: [
      { icon: 'brand', title: 'Club profile', body: 'New players can see which games you play and what gear they need.' },
      { icon: 'calendar', title: 'Weekly sessions', body: 'Players can check class and scrimmage times in one place.' },
      { icon: 'post', title: 'Club updates', body: 'Coaches can share the week’s drills before practice.' },
    ],
  },
  {
    id: 'camps',
    audience: 'Day camps',
    benefits: [
      { icon: 'signup', title: 'Weekly registration', body: 'Parents can choose the camp week that fits their plans.' },
      { icon: 'calendar', title: 'Drop-off and pickup', body: 'Families can check where and when to meet each day.' },
      { icon: 'email', title: 'Packing reminders', body: 'Staff can email swim day packing lists to registered families.' },
    ],
  },
  {
    id: 'leagues',
    audience: 'Sports leagues',
    benefits: [
      { icon: 'signup', title: 'Division registration', body: 'Families can review age requirements and choose a division.' },
      { icon: 'calendar', title: 'Game schedules', body: 'Both teams can check the matchup, court and tipoff time.' },
      { icon: 'post', title: 'League announcements', body: 'Organizers can post gym closures and makeup dates.' },
    ],
  },
  {
    id: 'personal-training',
    audience: 'Personal trainers',
    benefits: [
      { icon: 'payment', title: 'Assessment fees', body: 'New clients can pay for their first assessment online.' },
      { icon: 'calendar', title: 'Training sessions', body: 'Clients can check their next session time and meeting spot.' },
      { icon: 'chat', title: 'Direct messages', body: 'Trainers can send each client exercises to try between sessions.' },
    ],
  },
] as const;
