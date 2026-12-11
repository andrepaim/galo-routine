// Path geometry from the Android club_checklist, club_prize and club_news drawables.
export const childDestinations = [
  {
    path: '/child', label: 'Hoje', description: 'Hoje',
    icon: 'M2,7l2,2 4,-4 -1.4,-1.4L4,6.2 3.4,5.6zM10,5h12v2H10zM2,15l2,2 4,-4 -1.4,-1.4L4,14.2l-0.6,-0.6zM10,13h12v2H10zM10,19h12v2H10z',
  },
  {
    path: '/child/rewards', label: 'Prêmios', description: 'Meus prêmios',
    icon: 'M5,3h14v2h3v3c0,2.76 -2.24,5 -5,5h-0.2A7,7 0,0 1,13 16.9V20h4v2H7v-2h4v-3.1A7,7 0,0 1,7.2 13H7c-2.76,0 -5,-2.24 -5,-5V5h3zM7,5v5a5,5 0,0 0,10 0V5zM4,7v1c0,1.3 0.83,2.41 2,2.83V7zM20,7h-2v3.83c1.17,-0.42 2,-1.53 2,-2.83z',
  },
  {
    path: '/child/news', label: 'Notícias', description: 'Notícias do Galo',
    icon: 'M4,3h16c1.1,0 2,0.9 2,2v14c0,1.1 -0.9,2 -2,2H4c-1.1,0 -2,-0.9 -2,-2V5c0,-1.1 0.9,-2 2,-2zM4,5v14h16V5zM6,7h5v5H6zM13,7h5v2h-5zM13,11h5v2h-5zM6,15h12v2H6z',
  },
] as const;
