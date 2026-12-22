package config

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
)

// Config 是 exe 的本地配置。
// 存放在 exe 同目录的 scpanel.json，属于敏感文件，已在 .gitignore 中排除。
type Config struct {
	// Listen 是 HTTP/WebSocket 监听地址，例如 "0.0.0.0:8787"
	Listen string `json:"listen"`
	// Token 是网页连接时必须提供的访问令牌
	Token string `json:"token"`
	// Passphrase 是游戏遥测口令；留空则从游戏 profile 的 attributes.xml 自动读取
	Passphrase string `json:"passphrase"`
	// GameDir 是游戏安装目录（包含 LIVE 的那一层）
	GameDir string `json:"game_dir"`
	// AllowRisky 放行会改变飞船状态的动作（默认关）
	AllowRisky bool `json:"allow_risky"`
	// CheckUpdate 是否通过 GitHub 检查更新（默认开启，可在配置里关掉）
	CheckUpdate bool `json:"check_update"`
	// Inject 保存前端注入的 CSS / JS，跨浏览器生效
	Inject Inject `json:"inject"`
}

// Inject 是用户自定义注入内容。
type Inject struct {
	CSS string `json:"css"`
	JS  string `json:"js"`
}

const (
	fileName       = "scpanel.json"
	DefaultListen  = "0.0.0.0:8787"
	LocalhostOnly  = "127.0.0.1:8787"
)

// Path 返回配置文件路径：优先 exe 同目录，失败则退回用户配置目录。
func Path() string {
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		if writable(dir) {
			return filepath.Join(dir, fileName)
		}
	}
	if dir, err := os.UserConfigDir(); err == nil {
		return filepath.Join(dir, "scpanel", fileName)
	}
	return fileName
}

func writable(dir string) bool {
	probe := filepath.Join(dir, ".scpanel-write-test")
	if err := os.WriteFile(probe, []byte("x"), 0o600); err != nil {
		return false
	}
	os.Remove(probe)
	return true
}

// Load 读取配置；不存在时生成默认值并落盘。
func Load() (*Config, error) {
	p := Path()
	c := &Config{}

	exists := false
	if b, err := os.ReadFile(p); err == nil {
		exists = true
		// 解析失败不致命，用默认值继续，避免配置文件损坏导致 exe 起不来
		_ = json.Unmarshal(b, c)
	}

	changed := false
	if c.Listen == "" {
		c.Listen = DefaultListen
		changed = true
	}
	if c.Token == "" {
		c.Token = newToken()
		changed = true
	}
	// 首次生成配置时默认开启更新检查；已存在的配置尊重用户的选择
	if !exists {
		c.CheckUpdate = true
		changed = true
	}
	if c.GameDir == "" {
		if d := DetectGameDir(); d != "" {
			c.GameDir = d
			changed = true
		}
	}

	if changed {
		_ = c.Save()
	}
	return c, nil
}

// Save 原子写入，避免写一半时程序被杀掉导致配置损坏。
func (c *Config) Save() error {
	p := Path()
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, p)
}

func newToken() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		// 极端情况下退回一个固定值，至少不会 panic
		return "scpanel-fallback-token"
	}
	return hex.EncodeToString(b)
}
