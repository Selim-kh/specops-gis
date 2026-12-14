import { Routes } from '@angular/router';
import { ShellComponent } from './layout/shell/shell.component';

export const routes: Routes = [
  {
    path: '',
    component: ShellComponent,
    children: [
      {
        path: 'map/2d',
        loadComponent: () =>
          import('./features/map-2d/map-2d.component').then((m) => m.Map2dComponent),
      },
      {
        path: 'map/3d',
        loadComponent: () =>
          import('./features/map-3d/map-3d.component').then((m) => m.Map3dComponent),
      },
      {
        path: '',
        redirectTo: 'map/2d',
        pathMatch: 'full',
      },

    ],
  },
];
