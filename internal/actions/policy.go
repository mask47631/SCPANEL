package actions

import "strings"

// Level 表示动作的危险等级。
type Level int

const (
	// LevelNormal 是普通动作，前端点一下即触发。
	LevelNormal Level = iota
	// LevelRisky 会改变飞船可进入状态（舱门、舱口、撤离）。
	LevelRisky
	// LevelDanger 后果不可逆（自毁、弹射、全船断电）。
	LevelDanger
)

// 危险动作清单。
//
// 游戏端对这些动作没有二次确认，一旦触发立即执行。
// 因此 exe 侧要求前端必须显式带上 confirmed 标记才放行，
// 前端对应地做两步确认。exe 侧始终强制校验，前端无法绕过。
var (
	danger = map[string]bool{
		"v_self_destruct": true, // 自毁
		"v_eject":         true, // 弹射
		"v_power_set_off": true, // 全船断电
	}

	risky = map[string]bool{
		"v_open_all_doors":       true,
		"v_unlock_all_doors":     true,
		"v_unlock_all_ports":     true,
		"v_toggle_all_doorlocks": true,
		"v_toggle_all_portlocks": true,
		"v_emergency_exit":       true,
	}
)

// LevelOf 返回动作的危险等级。
func LevelOf(name string) Level {
	n := strings.TrimSpace(name)
	if danger[n] {
		return LevelDanger
	}
	if risky[n] {
		return LevelRisky
	}
	return LevelNormal
}

// NeedsConfirm 判断动作是否需要显式确认。
func NeedsConfirm(name string) bool {
	return LevelOf(name) != LevelNormal
}

// Check 校验动作能否触发。
// confirmed 表示前端已完成二次确认；危险动作缺少该标记一律拒绝。
func Check(name string, confirmed bool) error {
	n := strings.TrimSpace(name)
	if n == "" {
		return ErrEmpty
	}
	if NeedsConfirm(n) && !confirmed {
		return ErrNeedConfirm
	}
	return nil
}

// DangerousList 返回所有需要确认的动作，供前端渲染红色按钮。
func DangerousList() []string {
	out := make([]string, 0, len(danger)+len(risky))
	for k := range danger {
		out = append(out, k)
	}
	for k := range risky {
		out = append(out, k)
	}
	return out
}

type policyError string

func (e policyError) Error() string { return string(e) }

const (
	ErrEmpty       = policyError("动作名为空")
	ErrNeedConfirm = policyError("该动作危险，需二次确认后才能触发")
)
