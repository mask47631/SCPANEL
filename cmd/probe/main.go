//go:build probe

// 探测工具：验证能否连上游戏遥测服务，读取动作清单与遥测帧。
// 仅用于开发期验证，不是交付产物。
//
// 用法：
//
//	SC_PASS=<口令> ./probe.exe            # 摘要模式
//	SC_PASS=<口令> ./probe.exe -json      # 导出整帧 JSON（排查字段用）
//	SC_PASS=<口令> ./probe.exe -actions   # 导出全部动作清单
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/metadata"
	"google.golang.org/protobuf/encoding/protojson"

	pb "scpanel/internal/pb/sc/game/telemetry/v1"
)

func locNames(ls []*pb.LocationName) string {
	out := ""
	for i, l := range ls {
		if i > 0 {
			out += " > "
		}
		out += l.DisplayName
	}
	return out
}

func main() {
	addr := flag.String("addr", "127.0.0.1:2942", "遥测服务地址")
	frames := flag.Int("n", 3, "读取帧数")
	asJSON := flag.Bool("json", false, "导出整帧 JSON")
	allActions := flag.Bool("actions", false, "导出全部动作清单")
	flag.Parse()

	pass := os.Getenv("SC_PASS")
	if pass == "" {
		fmt.Println("需要环境变量 SC_PASS")
		os.Exit(1)
	}

	conn, err := grpc.NewClient(*addr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		fmt.Println("连接失败:", err)
		os.Exit(1)
	}
	defer conn.Close()

	cli := pb.NewGameTelemetryServiceClient(conn)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	ctx = metadata.AppendToOutgoingContext(ctx, "authorization", "Bearer "+pass)

	fmt.Println("=== ListTriggerableActions ===")
	list, err := cli.ListTriggerableActions(ctx, &pb.ListTriggerableActionsRequest{})
	if err != nil {
		fmt.Println("列动作失败:", err)
	} else {
		fmt.Printf("动作总数: %d\n", len(list.Actions))
		if *allActions {
			cats := map[string][]*pb.TriggerableAction{}
			for _, a := range list.Actions {
				cats[a.Category] = append(cats[a.Category], a)
			}
			for c, as := range cats {
				fmt.Printf("\n[%s] %d 个\n", c, len(as))
				for _, a := range as {
					h := ""
					if a.Holdable {
						h = "  (holdable)"
					}
					fmt.Printf("  %s%s\n", a.ActionName, h)
				}
			}
		} else {
			cats := map[string]int{}
			holdable := 0
			for _, a := range list.Actions {
				cats[a.Category]++
				if a.Holdable {
					holdable++
				}
			}
			fmt.Printf("可按住(holdable): %d\n", holdable)
			fmt.Println("分类统计:")
			for c, n := range cats {
				fmt.Printf("  %-30s %d\n", c, n)
			}
			fmt.Println("holdable 动作:")
			for _, a := range list.Actions {
				if a.Holdable {
					fmt.Printf("  %-42s cat=%s\n", a.ActionName, a.Category)
				}
			}
		}
	}

	fmt.Printf("\n=== TelemetryStream（取 %d 帧）===\n", *frames)
	sctx, scancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer scancel()
	sctx = metadata.AppendToOutgoingContext(sctx, "authorization", "Bearer "+pass)

	stream, err := cli.TelemetryStream(sctx, &pb.TelemetryStreamRequest{})
	if err != nil {
		fmt.Println("开流失败:", err)
		os.Exit(1)
	}

	mo := protojson.MarshalOptions{
		Multiline:       true,
		Indent:          "  ",
		EmitUnpopulated: false,
		UseProtoNames:   true,
	}

	for i := 0; i < *frames; i++ {
		frame, err := stream.Recv()
		if err == io.EOF {
			fmt.Println("流结束")
			break
		}
		if err != nil {
			fmt.Println("接收失败:", err)
			break
		}

		if *asJSON {
			fmt.Printf("\n--- 帧 %d JSON ---\n", i+1)
			b, err := mo.Marshal(frame)
			if err != nil {
				fmt.Println("JSON 序列化失败:", err)
				continue
			}
			fmt.Println(string(b))
			continue
		}

		fmt.Printf("\n--- 帧 %d ---\n", i+1)
		if frame.Header != nil {
			fmt.Printf("header: seq=%d game_time_unix_ms=%d\n",
				frame.Header.Sequence, frame.Header.GameTimeUnixMs)
		}
		fmt.Printf("各部分存在: vehicle=%v weapons=%v events=%v actor=%v turret=%v game=%v ff=%v\n",
			frame.Vehicle != nil, frame.Weapons != nil, frame.Events != nil,
			frame.Actor != nil, frame.Turret != nil, frame.Game != nil, frame.ForceFeedback != nil)

		if g := frame.Game; g != nil {
			fmt.Printf("game: state=%v menu_open=%v mode=%q debug=%v\n",
				g.State, g.MenuOpen, g.GameMode, g.Debug != nil)
		}

		if a := frame.Actor; a != nil {
			if v := a.Vitals; v != nil {
				fmt.Printf("actor.vitals: health=%.1f/%.1f oxygen=%.1f/%.1f hunger=%.1f/%.1f thirst=%.1f/%.1f temp=%.1f heart=%.0f\n",
					v.Health.GetCurrent(), v.Health.GetMax(),
					v.Oxygen.GetCurrent(), v.Oxygen.GetMax(),
					v.Hunger.GetCurrent(), v.Hunger.GetMax(),
					v.Thirst.GetCurrent(), v.Thirst.GetMax(),
					v.BodyTemperature.GetCurrent(), v.HeartRate)
			}
			if s := a.State; s != nil {
				fmt.Printf("actor.state: name=%q uec=%d crimestat=%d\n",
					s.PlayerName, s.UecBalance, s.CrimeStat)
				fmt.Printf("  locomotion=%v crew_role=%v seat=%q operator_mode=%v\n",
					s.Locomotion, s.CrewRole, s.SeatName, s.OperatorMode)
				if s.Location != nil {
					fmt.Printf("  location: %s\n", locNames(s.Location.Hierarchy))
					if s.Location.Jurisdiction != nil {
						fmt.Printf("  jurisdiction: %s (id=%s)\n",
							s.Location.Jurisdiction.DisplayName, s.Location.Jurisdiction.Id)
					}
				} else {
					fmt.Printf("  location: (未设置)\n")
				}
				if tc := s.TrackedContract; tc != nil {
					fmt.Printf("  tracked_contract 存在\n")
				} else {
					fmt.Printf("  tracked_contract: (无)\n")
				}
			}
			if e := a.Environment; e != nil {
				fmt.Printf("actor.environment: %v\n", e)
			}
		}

		if vf := frame.Vehicle; vf != nil && vf.State != nil {
			v := vf.State
			fmt.Printf("vehicle: name=%q class=%q maker=%q type=%v lights=%v\n",
				v.Name, v.ClassName, v.Manufacturer, v.Type, v.LightsEnabled)
		}

		if w := frame.Weapons; w != nil {
			fmt.Printf("weapons: 武器数=%d 反制数=%d settings=%v\n",
				len(w.Weapons), len(w.Countermeasures), w.Settings != nil)
			for i, ws := range w.Weapons {
				fmt.Printf("  weapon[%d]: %v\n", i, ws)
			}
		}
		if e := frame.Events; e != nil {
			fmt.Printf("events: %d 个\n", len(e.Events))
			for i, ev := range e.Events {
				fmt.Printf("  event[%d]: %v\n", i, ev)
			}
		}
	}

	// 帧间隔测算
	fmt.Println("\n=== 帧率测算（3 秒）===")
	rctx, rcancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer rcancel()
	rctx = metadata.AppendToOutgoingContext(rctx, "authorization", "Bearer "+pass)
	rs, err := cli.TelemetryStream(rctx, &pb.TelemetryStreamRequest{})
	if err == nil {
		start := time.Now()
		var first, last uint64
		n := 0
		for {
			f, err := rs.Recv()
			if err != nil {
				break
			}
			if f.Header != nil {
				if n == 0 {
					first = f.Header.Sequence
				}
				last = f.Header.Sequence
			}
			n++
			if time.Since(start) >= 3*time.Second {
				break
			}
		}
		el := time.Since(start).Seconds()
		fmt.Printf("收到 %d 帧 / %.2f 秒 = %.1f 帧/秒\n", n, el, float64(n)/el)
		if n > 1 && last > first {
			fmt.Printf("seq 跨度 %d → 平均每帧 seq 步长 %.2f\n", last-first, float64(last-first)/float64(n-1))
		}
	}

	fmt.Println("\n探测完成")
	_ = json.Marshal
}
