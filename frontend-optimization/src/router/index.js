
import { createRouter, createWebHashHistory } from 'vue-router';
import { authState, getDefaultHomeByRole } from '../stores/auth.js';
import MainLayout from '../layouts/MainLayout.vue';

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/LoginView.vue'),
    meta: { public: true }
  },
  {
    path: '/',
    component: MainLayout,
    children: [
      {
        path: '',
        redirect: () => getDefaultHomeByRole(authState.user?.role)
      },
      {
        path: 'seller',
        name: 'SellerWorkspace',
        component: () => import('../views/SellerWorkspace.vue'),
        meta: { roles: ['SELLER'] }
      },
      {
        path: 'warehouse',
        name: 'WarehouseWorkspace',
        component: () => import('../views/WarehouseWorkspace.vue'),
        meta: { roles: ['WAREHOUSE'] }
      },
      {
        path: 'operator',
        name: 'OperatorWorkspace',
        component: () => import('../views/OperatorWorkspace.vue'),
        meta: { roles: ['OPERATOR'] }
      },
      {
        path: 'replenishment',
        name: 'ReplenishmentView',
        component: () => import('../views/ReplenishmentView.vue'),
        meta: { roles: ['SELLER', 'WAREHOUSE', 'OPERATOR'] }
      }
    ]
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
];

const router = createRouter({
  history: createWebHashHistory(),
  routes
});

router.beforeEach((to) => {
  if (to.meta.public) {
    return true;
  }

  if (!authState.token || !authState.user) {
    return '/login';
  }

  if (
    Array.isArray(to.meta.roles) &&
    !to.meta.roles.includes(authState.user.role)
  ) {
    return getDefaultHomeByRole(authState.user.role);
  }

  return true;
});

export default router;
