import { createApp } from 'vue';
import { ElLoading } from 'element-plus';
// 显式引入函数式组件与指令样式，防止按需引入遗漏 ElMessage / ElMessageBox / v-loading 样式
import 'element-plus/es/components/base/style/css';
import 'element-plus/es/components/message/style/css';
import 'element-plus/es/components/message-box/style/css';
import 'element-plus/es/components/loading/style/css';
import { ShoppingCart, Box, WarningFilled, DataAnalysis } from '@element-plus/icons-vue';
import App from './App.vue';
import router from './router/index.js';
import './styles/theme.css';

const app = createApp(App);
app.use(router);
app.use(ElLoading);

// 仅按需注册侧边栏实际使用的 4 个导航图标，避免全量打包 300+ 图标
app.component('ShoppingCart', ShoppingCart);
app.component('Box', Box);
app.component('WarningFilled', WarningFilled);
app.component('DataAnalysis', DataAnalysis);

app.mount('#app');
