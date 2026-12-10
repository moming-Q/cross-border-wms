import { createRouter, createWebHashHistory } from 'vue-router';
import { authState, getDefaultHomeByRole } from '../stores/auth.js';
import LoginView from '../views/LoginView.vue';
import MainLayout from '../layouts/MainLayout.vue';
import SellerWorkspace from '../views/SellerWorkspace.vue';
import WarehouseWorkspace from '../views/WarehouseWorkspace.vue';
import OperatorWorkspace from '../views/OperatorWorkspace.vue';
import ReplenishmentView from '../views/ReplenishmentView.vue';

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: LoginView,
    meta: { public: true }
  },
  {
    path: '/',
    component: MainLayout,
    children: [
      { path: '', redirect: () => getDefaultHomeByRole(authState.user?.role) },
      {
        path: 'seller',
        name: 'SellerWorkspace',
        component: SellerWorkspace,
        meta: { roles: ['SELLER'] }
      },
      {
        path: 'warehouse',
        name: 'WarehouseWorkspace',
        component: WarehouseWorkspace,
        meta: { roles: ['WAREHOUSE'] }
      },
      {
        path: 'operator',
        name: 'OperatorWorkspace',
        component: OperatorWorkspace,
        meta: { roles: ['OPERATOR'] }
      },
      {
        path: 'replenishment',
        name: 'ReplenishmentView',
        component: ReplenishmentView,
        meta: { roles: ['SELLER', 'WAREHOUSE', 'OPERATOR'] }
      }
    ]
  },
  { path: '/:pathMatch(.*)*', redirect: '/' }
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
  if (Array.isArray(to.meta.roles) && !to.meta.roles.includes(authState.user.role)) {
    return getDefaultHomeByRole(authState.user.role);
  }
  return true;
});

export default router;
