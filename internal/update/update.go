package update

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Release 是 GitHub Releases API 返回的单个发布。
type Release struct {
	TagName string  `json:"tag_name"`
	Name    string  `json:"name"`
	HTMLURL string  `json:"html_url"`
	Body    string  `json:"body"`
	Assets  []Asset `json:"assets"`
}

// Asset 是发布包里的一个文件。
type Asset struct {
	Name        string `json:"name"`
	DownloadURL string `json:"browser_download_url"`
	Size        int64  `json:"size"`
}

const apiBase = "https://api.github.com/repos"

// Latest 查询仓库的最新发布。
func Latest(ctx context.Context, repo string) (*Release, error) {
	url := fmt.Sprintf("%s/%s/releases/latest", apiBase, repo)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "SCPANEL-updater")

	cli := &http.Client{Timeout: 12 * time.Second}
	resp, err := cli.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		// 仓库还没有任何发布
		return nil, nil
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GitHub 返回 %s", resp.Status)
	}

	var rel Release
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return nil, err
	}
	return &rel, nil
}

// Compare 比较两个版本号，返回 >0 表示 latest 更新。
// 只做「点分数字」比较，忽略 v 前缀与预发布后缀。
func Compare(current, latest string) int {
	c := parse(current)
	l := parse(latest)
	n := len(c)
	if len(l) > n {
		n = len(l)
	}
	for i := 0; i < n; i++ {
		var cv, lv int
		if i < len(c) {
			cv = c[i]
		}
		if i < len(l) {
			lv = l[i]
		}
		if cv != lv {
			if cv < lv {
				return 1
			}
			return -1
		}
	}
	return 0
}

func parse(v string) []int {
	v = strings.TrimSpace(v)
	v = strings.TrimPrefix(v, "v")
	v = strings.TrimPrefix(v, "V")
	// 砍掉预发布后缀
	if i := strings.IndexAny(v, "-+"); i >= 0 {
		v = v[:i]
	}
	parts := strings.Split(v, ".")
	out := make([]int, 0, len(parts))
	for _, p := range parts {
		n, err := strconv.Atoi(strings.TrimSpace(p))
		if err != nil {
			break
		}
		out = append(out, n)
	}
	return out
}

// PickExe 从发布包里挑出 Windows 可执行文件。
func (r *Release) PickExe() *Asset {
	for i := range r.Assets {
		n := strings.ToLower(r.Assets[i].Name)
		if strings.HasSuffix(n, ".exe") {
			return &r.Assets[i]
		}
	}
	return nil
}
