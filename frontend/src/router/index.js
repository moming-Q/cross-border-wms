import { createRouter, createWebHashHistory } from 'vue-router';
import { authState, getDefaultHomeByRole } from '../stores/auth.js';
import MainLayout from '../layouts/MainLayout.vue';

const APP_TITLE_SUFFIX = '跨境电商智能仓储与物流系统';

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/LoginView.vue'),
    meta: { public: true, title: '账号登录' }
  },
  {
    path: '/',
    component: MainLayout,
    children: [
      { path: '', redirect: () => getDefaultHomeByRole(authState.user?.role) },
      {
        path: 'seller',
        name: 'SellerWorkspace',
        component: () => import('../views/SellerWorkspace.vue'),
        meta: { roles: ['SELLER'], title: '卖家工作台' }
      },
      {
        path: 'warehouse',
        name: 'WarehouseWorkspace',
        component: () => import('../views/WarehouseWorkspace.vue'),
        meta: { roles: ['WAREHOUSE'], title: '仓库作业工作台' }
      },
      {
        path: 'operator',
        name: 'OperatorWorkspace',
        component: () => import('../views/OperatorWorkspace.vue'),
        meta: { roles: ['OPERATOR'], title: '运营风控工作台' }
      },
      {
        path: 'replenishment',
        name: 'ReplenishmentView',
        component: () => import('../views/ReplenishmentView.vue'),
        meta: { roles: ['SELLER', 'WAREHOUSE', 'OPERATOR'], title: '云端分仓补货中心' }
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

router.afterEach((to) => {
  const pageTitle = to.meta?.title;
  document.title = pageTitle ? `${pageTitle} | ${APP_TITLE_SUFFIX}` : APP_TITLE_SUFFIX;
});

export default router;
