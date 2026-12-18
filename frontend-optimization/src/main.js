
import { createApp } from 'vue';

import {
  ShoppingCart,
  Box,
  WarningFilled,
  DataAnalysis
} from '@element-plus/icons-vue';

import App from './App.vue';
import router from './router/index.js';
import './styles/theme.css';

const app = createApp(App);

app.use(router);

// 注册项目实际使用的四个导航图标
app.component('ShoppingCart', ShoppingCart);
app.component('Box', Box);
app.component('WarningFilled', WarningFilled);
app.component('DataAnalysis', DataAnalysis);

app.mount('#app');
