<script setup lang="ts">
import { reactive, ref } from 'vue'
import { KeyRound, Lock, LogIn, ShieldCheck, Smartphone, User } from 'lucide-vue-next'
import { authApi, setDataModeOverride } from '../shared/api'
import { notifyToast, useCrmStore } from '../shared/crmSharedStore'

const store = useCrmStore()

const mode = ref<'login' | 'forgot'>('login')
const loading = ref(false)
const errorMsg = ref('')

const loginForm = reactive({
  username: 'xiaonan',
  password: 'Sunshine@2026',
})

const forgotForm = reactive({
  phone: '13800000007',
  code: '',
  newPassword: '',
  smsSent: false,
})

async function handleLogin() {
  errorMsg.value = ''
  loading.value = true
  try {
    await store.loginWithApi(loginForm.username.trim(), loginForm.password)
  } catch (err: any) {
    errorMsg.value = err?.message || '登录失败，请检查后端 API 是否已启动'
  } finally {
    loading.value = false
  }
}

function quickFill(username: string) {
  loginForm.username = username
  loginForm.password = 'Sunshine@2026'
}

async function handleSendSms() {
  errorMsg.value = ''
  try {
    await authApi.sendSmsCode(forgotForm.phone.trim())
    forgotForm.smsSent = true
    notifyToast('验证码已发送（开发模式可在后端控制台查看验证码）', 'info')
  } catch (err: any) {
    errorMsg.value = err?.message || '发送验证码失败'
  }
}

async function handleResetPassword() {
  errorMsg.value = ''
  loading.value = true
  try {
    await authApi.resetPassword(forgotForm.phone.trim(), forgotForm.code.trim(), forgotForm.newPassword)
    notifyToast('密码重置成功，请使用新密码登录！', 'success')
    mode.value = 'login'
  } catch (err: any) {
    errorMsg.value = err?.message || '重置密码失败'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="alg-backdrop">
    <div class="alg-card crm-card">
      <div class="alg-brand">
        <span class="alg-logo-badge"><ShieldCheck :size="20" /></span>
        <div>
          <h2>SUNSHINE CRM · 真实后端联调登录</h2>
          <p>已连接 .NET 8 API + MySQL 8 + SignalR 实时总线</p>
        </div>
      </div>

      <div v-if="errorMsg" class="alg-error">{{ errorMsg }}</div>

      <form v-if="mode === 'login'" class="alg-form" @submit.prevent="handleLogin">
        <div>
          <label class="alg-label">员工账号 / 姓名</label>
          <div class="alg-input-wrap">
            <User :size="15" />
            <input v-model="loginForm.username" class="crm-input alg-input" placeholder="如 xiaonan / liugang / auditor" required />
          </div>
        </div>

        <div>
          <label class="alg-label">密码</label>
          <div class="alg-input-wrap">
            <Lock :size="15" />
            <input v-model="loginForm.password" type="password" class="crm-input alg-input" required />
          </div>
        </div>

        <div class="alg-quick-row">
          <span>快捷填充测试账号：</span>
          <button type="button" class="alg-chip" @click="quickFill('liugang')">刘刚 (总经理)</button>
          <button type="button" class="alg-chip" @click="quickFill('xiaonan')">肖楠 (业务员)</button>
          <button type="button" class="alg-chip" @click="quickFill('auditor')">审核岗 (只读)</button>
        </div>

        <button type="submit" class="crm-btn crm-btn-primary alg-submit" :disabled="loading">
          <LogIn :size="15" />
          {{ loading ? '登录校验中...' : '登录 SUNSHINE CRM' }}
        </button>

        <div class="alg-footer-links">
          <button type="button" class="alg-link" @click="mode = 'forgot'; errorMsg = ''">忘记密码？短信找回</button>
          <button type="button" class="alg-link muted" @click="setDataModeOverride('mock')">切回离线 Mock 演示模式</button>
        </div>
      </form>

      <form v-else class="alg-form" @submit.prevent="handleResetPassword">
        <div>
          <label class="alg-label">绑定手机号</label>
          <div class="alg-sms-row">
            <div class="alg-input-wrap" style="flex:1">
              <Smartphone :size="15" />
              <input v-model="forgotForm.phone" class="crm-input alg-input" placeholder="如 13800000007" required />
            </div>
            <button type="button" class="crm-btn crm-btn-outline" @click="handleSendSms">发验证码</button>
          </div>
        </div>

        <div>
          <label class="alg-label">短信验证码</label>
          <div class="alg-input-wrap">
            <KeyRound :size="15" />
            <input v-model="forgotForm.code" class="crm-input alg-input" placeholder="6位验证码" required />
          </div>
        </div>

        <div>
          <label class="alg-label">新密码</label>
          <div class="alg-input-wrap">
            <Lock :size="15" />
            <input v-model="forgotForm.newPassword" type="password" class="crm-input alg-input" placeholder="输入新密码" required />
          </div>
        </div>

        <button type="submit" class="crm-btn crm-btn-primary alg-submit" :disabled="loading">
          {{ loading ? '提交中...' : '确认重置密码' }}
        </button>

        <div class="alg-footer-links">
          <button type="button" class="alg-link" @click="mode = 'login'; errorMsg = ''">返回账号密码登录</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.alg-backdrop {
  position: fixed;
  inset: 0;
  z-index: 200;
  background: linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #334155 100%);
  display: grid;
  place-items: center;
  padding: 20px;
}

.alg-card {
  width: min(440px, 100%);
  padding: 28px;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
}

.alg-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.alg-logo-badge {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: var(--crm-brand-soft);
  color: var(--crm-brand);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.alg-brand h2 {
  font-size: 17px;
  font-weight: 700;
  color: var(--crm-ink);
}

.alg-brand p {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--crm-text-muted);
}

.alg-error {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
  font-size: 12.5px;
}

.alg-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.alg-label {
  display: block;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--crm-text-secondary);
  margin-bottom: 5px;
}

.alg-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.alg-input-wrap svg {
  position: absolute;
  left: 11px;
  color: var(--crm-text-muted);
}

.alg-input {
  width: 100%;
  padding-left: 34px;
}

.alg-sms-row {
  display: flex;
  gap: 8px;
}

.alg-quick-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.alg-chip {
  border: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  color: var(--crm-text-secondary);
}

.alg-chip:hover {
  border-color: var(--crm-brand-border);
  color: var(--crm-brand-active);
}

.alg-submit {
  width: 100%;
  height: 40px;
}

.alg-footer-links {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 2px;
}

.alg-link {
  border: none;
  background: transparent;
  padding: 0;
  font-size: 12.5px;
  color: var(--crm-brand);
}

.alg-link.muted {
  color: var(--crm-text-muted);
}
</style>
