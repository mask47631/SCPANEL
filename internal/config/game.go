package config

import (
	"encoding/json"
	"encoding/xml"
	"os"
	"path/filepath"
	"strings"
)

// channels 是可能存在的游戏频道目录。
var channels = []string{"LIVE", "PTU", "EPTU", "HOTFIX", "TECH-PREVIEW"}

// DetectGameDir 猜测游戏安装目录：包含 LIVE/PTU 等频道目录的那一层。
// 找不到返回空串，由用户在界面里手填。
func DetectGameDir() string {
	var roots []string

	for _, drive := range []string{"C:", "D:", "E:", "F:", "G:"} {
		roots = append(roots,
			filepath.Join(drive+string(filepath.Separator), "Program Files", "Roberts Space Industries", "StarCitizen"),
			filepath.Join(drive+string(filepath.Separator), "RSI", "StarCitizen"),
			filepath.Join(drive+string(filepath.Separator), "StarCitizen"),
			filepath.Join(drive+string(filepath.Separator), "Games", "StarCitizen"),
		)
	}
	if home, err := os.UserHomeDir(); err == nil {
		roots = append(roots, filepath.Join(home, "Games", "StarCitizen"))
	}

	for _, r := range roots {
		for _, ch := range channels {
			if isDir(filepath.Join(r, ch)) {
				return r
			}
		}
	}
	return ""
}

func isDir(p string) bool {
	st, err := os.Stat(p)
	return err == nil && st.IsDir()
}

// ProfilePath 返回某频道的 attributes.xml 路径。
// 注意目录名在实测中是小写的 client。
func ProfilePath(gameDir, channel string) string {
	if gameDir == "" {
		return ""
	}
	base := filepath.Join(gameDir, channel, "user")
	// 优先小写，其次首字母大写，兼容不同安装
	for _, c := range []string{"client", "Client"} {
		p := filepath.Join(base, c, "0", "Profiles", "default", "attributes.xml")
		if fileExists(p) {
			return p
		}
	}
	return ""
}

func fileExists(p string) bool {
	st, err := os.Stat(p)
	return err == nil && !st.IsDir()
}

// attr 是 attributes.xml 的一行：<Attr name="..." value="..."/>
type attr struct {
	Name  string `xml:"name,attr"`
	Value string `xml:"value,attr"`
}

type attrRoot struct {
	Attrs []attr `xml:"Attr"`
}

// ReadPassphrase 从游戏 profile 读取遥测口令。
// 这是游戏自己写下的配置（官方 StarDeck 插件也这么做），不是读内存。
func ReadPassphrase(gameDir string) string {
	for _, ch := range channels {
		p := ProfilePath(gameDir, ch)
		if p == "" {
			continue
		}
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var root attrRoot
		if err := xml.Unmarshal(b, &root); err != nil {
			continue
		}
		for _, a := range root.Attrs {
			if a.Name == "GameTelemetryPassphrase" && a.Value != "" {
				return a.Value
			}
		}
	}
	return ""
}

// TelemetryEnabled 判断游戏内是否已打开遥测开关。
func TelemetryEnabled(gameDir string) bool {
	for _, ch := range channels {
		p := ProfilePath(gameDir, ch)
		if p == "" {
			continue
		}
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var root attrRoot
		if err := xml.Unmarshal(b, &root); err != nil {
			continue
		}
		for _, a := range root.Attrs {
			if a.Name == "GameTelemetryEnabled" {
				return a.Value == "1" || strings.EqualFold(a.Value, "true")
			}
		}
	}
	return false
}

type buildManifest struct {
	Data struct {
		Branch  string `json:"Branch"`
		Version string `json:"Version"`
	} `json:"Data"`
}

// GameVersion 读取游戏版本号（例如 5.0.205.33738）。
func GameVersion(gameDir string) string {
	if gameDir == "" {
		return ""
	}
	for _, ch := range channels {
		p := filepath.Join(gameDir, ch, "build_manifest.id")
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var m buildManifest
		if err := json.Unmarshal(b, &m); err != nil {
			continue
		}
		if m.Data.Version != "" {
			return m.Data.Version
		}
	}
	return ""
}
