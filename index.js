(() => {
  const { metro, patcher, ui } = vendetta;
  const { React, ReactNative: RN } = metro.common;
  const h = React.createElement;
  const patches = [];
  const toast = (t) => ui.toasts.showToast(t);
  const asset = (n) => ui.assets.getAssetIDByName(n);

  // Built-in Discord multi-account modules: the plugin never reads tokens
  function getAccounts() {
    const store = metro.findByStoreName("MultiAccountStore");
    const list = store?.getValidUsers?.() ?? store?.getUsers?.() ?? [];
    return Array.from(list);
  }

  async function switchTo(id) {
    const actions = metro.findByProps("switchAccount");
    if (!actions) return toast("Switcher: switchAccount not found");
    try { await actions.switchAccount(id); }
    catch (e) { toast("Switcher: " + (e?.message ?? e)); }
  }

  function AccountButton() {
    const [open, setOpen] = React.useState(false);
    const me = metro.findByStoreName("UserStore")?.getCurrentUser?.()?.id;
    const icon = asset("UserIcon");
    const accounts = open ? getAccounts() : [];

    return h(RN.View, null,
      h(RN.Pressable, {
        onPress: () => setOpen(true),
        accessibilityLabel: "Switch account",
        hitSlop: 8,
        style: { padding: 8 },
      }, icon
        ? h(RN.Image, { source: icon, style: { width: 24, height: 24, tintColor: "#b5bac1" } })
        : h(RN.Text, { style: { fontSize: 20 } }, "👤")),
      h(RN.Modal, { visible: open, transparent: true, animationType: "fade", onRequestClose: () => setOpen(false) },
        h(RN.Pressable, {
          onPress: () => setOpen(false),
          style: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
        },
          h(RN.View, { style: { backgroundColor: "#2b2d31", borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 32 } },
            accounts.length === 0
              ? h(RN.Text, { style: { color: "#dbdee1" } }, "Аккаунты не найдены")
              : accounts.map((a) => h(RN.Pressable, {
                  key: a.id,
                  disabled: a.id === me,
                  onPress: () => { setOpen(false); switchTo(a.id); },
                  style: { paddingVertical: 14 },
                }, h(RN.Text, { style: { color: "#f2f3f5", fontSize: 16 } },
                  (a.username ?? a.id) + (a.id === me ? "  ✓" : ""))))))));
  }

  const seen = new Set();

  // Adds the head once, even if several nested components match
  const Wrapped = React.createContext(false);
  function Slot({ children, after }) {
    if (React.useContext(Wrapped)) return children;
    const main = after ? h(RN.View, { style: { flex: 1 } }, children) : children;
    return h(Wrapped.Provider, { value: true },
      h(RN.View, { style: { flexDirection: "row", alignItems: "center", alignSelf: after ? "stretch" : "auto" } },
        after ? main : h(AccountButton),
        after ? h(AccountButton) : main));
  }

  // Opens the login screen and asks Discord to keep the current account saved
  function addAccount() {
    RN.Alert.alert(
      "Добавить аккаунт",
      "Откроется экран входа. Убедитесь, что помните пароль и от ТЕКУЩЕГО аккаунта: на части версий Discord может его не сохранить.",
      [
        { text: "Отмена", style: "cancel" },
        { text: "Продолжить", onPress: () => {
          const dispatcher = metro.common.FluxDispatcher;
          if (!dispatcher) return toast("Switcher: dispatcher не найден");
          dispatcher.dispatch({ type: "LOGOUT", isSwitchingAccount: true });
        } },
      ]);
  }
  const gearIds = () => ["SettingsIcon", "ic_settings", "ic_cog_24px", "ic_settings_24px"]
    .map(asset).filter((id) => id !== undefined);

  function Settings() {
    return h(RN.View, { style: { padding: 16, alignItems: "flex-start" } },
      h(RN.View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", alignSelf: "stretch" } },
        h(AccountButton),
        h(RN.Pressable, { onPress: addAccount, accessibilityLabel: "Add account", hitSlop: 8, style: { padding: 8 } },
          h(RN.Text, { style: { color: "#b5bac1", fontSize: 30 } }, "+"))),
      h(RN.Text, { selectable: true, style: { color: "#dbdee1", marginTop: 16 } },
        "Диагностика:\n" + (Array.from(seen).join("\n") || "шестерёнка не найдена")));
  }

  return {
    onLoad() {
      // Turns on Discord's own multi-account screen (add / remember accounts)
      const store = metro.findByStoreName("MultiAccountStore");
      if (store?.getCanUseMultiAccountMobile) {
        patches.push(patcher.instead("getCanUseMultiAccountMobile", store, () => true));
        store.emitChange?.();
        seen.add("multi-account: включён (store)");
      } else seen.add("multi-account: функция не найдена");

      const runtime = metro.findByProps("jsx", "jsxs");
      if (runtime) {
        const bell = /^(уведомления|notifications|inbox|входящие)/i;
        const edit = /^(редактировать профиль|edit profile)$/i;
        let logged = 0;
        for (const method of ["jsx", "jsxs"]) {
          patches.push(patcher.after(method, runtime, (args, result) => {
            const props = args[1];
            if (!props?.onPress) return result;
            const label = [props.accessibilityLabel, props.text].find((v) => typeof v === "string");
            if (!label) return result;
            const line = "кнопка: " + label.slice(0, 30);
            if (logged < 40 && !seen.has(line)) { logged++; seen.add(line); }
            if (bell.test(label)) return h(Slot, { key: result?.key }, result);
            if (edit.test(label)) return h(Slot, { key: result?.key, after: true }, result);
            return result;
          }));
        }
      }
      if (runtime) {
        const names = new Set();
        const wanted = /youbar|notificationsbutton|profile.*(header|button|action)|header.*(button|right|action)/i;
        for (const method of ["jsx", "jsxs"]) {
          patches.push(patcher.after(method, runtime, (args, result) => {
            const type = args[0];
            if (!type || typeof type === "string") return result;
            const name = type.displayName || type.name || type.type?.displayName || type.type?.name || type.render?.name;
            if (!name || !wanted.test(name)) return result;
            if (names.size < 40 && !names.has(name)) { names.add(name); seen.add(name); }
            return result;
          }));
        }
      }
      const gears = gearIds();
      seen.add("значков шестерёнки: " + gears.length);
      if (!runtime || !gears.length) return;
      const isGear = (v) => gears.includes(v) || gears.includes(v?.props?.source);
      for (const method of ["jsx", "jsxs"]) {
        patches.push(patcher.after(method, runtime, (args, result) => {
          const [type, props] = args;
          if (!props || !(isGear(props.icon) || isGear(props.source))) return result;
          const name = type?.displayName ?? type?.name ?? type?.type?.name ?? type?.render?.name ?? "?";
          if (seen.size < 25) seen.add(name + " {" + Object.keys(props).join(",") + "}");
          if (!props.onPress || !isGear(props.icon)) return result;
          return h(Slot, { key: result?.key }, result);
        }));
      }
    },
    onUnload() {
      patches.splice(0).forEach((unpatch) => unpatch());
    },
    settings: Settings,
  };
})()
