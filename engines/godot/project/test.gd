# Replays the recorded runs through Godot's own physics.
#   godot --headless --path engines/godot/project --script test.gd
extends SceneTree

const Practice := preload("res://practice.gd")
const M := 0.0254
# Runs that part ways with the recording at the limit of the engine's precision. Anything else that differs is a failure.
const KNOWN := {
	"slope slide": "clips the ramp's knife edge by 1.6 mm, which Godot does not report as a contact",
	"gauntlet": "slides off the last 0.74 inches of a ramp's thin tip, which Jolt does not report, so it brakes one tick early",
	"random 2, station 2": "ends on the tick it touches a wall, which Jolt puts 1.3 inches away",
	"random 8, station 8": "lands on a ledge with 0.01 inches of overlap, which Jolt does not report, so it mantles instead",
	"random 33, station 1": "slides off the edge of a thin post and clears it one tick apart",
}
var failures := 0
var matched := 0

func _init() -> void:
	run.call_deferred()

func run() -> void:
	var data := Practice.load_runs()
	print("physics: ", ProjectSettings.get_setting("physics/3d/physics_engine"))
	var ticks := 0
	var spent := 0
	for r in data.runs:
		var world := Node3D.new()
		root.add_child(world)
		for b in (data.practice if r.world is String else r.world):
			Practice.add_brush(world, b)
		var body := LegendaryMovementBody.new()
		world.add_child(body)
		body.global_position = Vector3(r.pos[0], r.pos[1], r.pos[2]) * M
		body.reset()
		body.launch(Vector3(r.vel[0], r.vel[1], r.vel[2]) * M)
		body.use_preset(r.preset)
		await physics_frame
		await physics_frame
		var seen: Array[String] = []
		body.moved.connect(func(event: String, _speed: float) -> void: seen.append(event))
		var tick := 0
		var state := 0
		var worst := 0.0
		var first_off := -1
		var began := Time.get_ticks_usec()
		for row in r.inputs:
			for _i in int(row[0]):
				body.move_input = Vector2(row[2], row[1])
				body.yaw = row[3]
				body.pitch = row[4]
				body.crouch = "c" in row[5]
				body.sprint = "s" in row[5]
				if "j" in row[5]: body.press_jump()
				if "g" in row[5]: body.press_grapple()
				if "l" in row[5]: body.press_move_key()
				body.tick()
				tick += 1
				if state < r.states.size() and r.states[state][0] == tick:
					var s: Array = r.states[state]
					var off := (body.global_position / M).distance_to(Vector3(s[1], s[2], s[3]))
					worst = maxf(worst, off)
					if off > 1.0 and first_off < 0: first_off = tick
					state += 1
		spent += Time.get_ticks_usec() - began
		ticks += tick
		var want: Array[String] = []
		for e in r.events: want.append(e[1])
		var ok := seen == want and worst < 1.0
		var known: bool = not ok and KNOWN.has(r.name)
		if ok: matched += 1
		elif not known: failures += 1
		print("%s  %s: worst %.3f hu%s" % ["ok   " if ok else "known" if known else "FAIL ", r.name, worst, "" if ok else ", first off at tick %d of %d, events %s" % [first_off, tick, "match" if seen == want else "differ"]])
		world.free()
	print("%d of %d runs match, %.0f us per tick" % [matched, data.runs.size(), float(spent) / ticks])
	quit(1 if failures else 0)
