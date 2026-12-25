# Plays the demo for a moment with real input actions.
#   godot --headless --path engines/godot/project --script demo_test.gd [-- picture.png]
extends SceneTree

func _init() -> void:
	run.call_deferred()

func ticks(n: int) -> void:
	for _i in n: await physics_frame

func run() -> void:
	var demo: Node3D = load("res://demo.tscn").instantiate()
	root.add_child(demo)
	await ticks(5)
	var player: LegendaryMovementBody = demo.player
	var seen: Array[String] = []
	player.moved.connect(func(event: String, _speed: float) -> void: seen.append(event))
	var shapes := player.get_children().filter(func(c: Node) -> bool: return c is CollisionShape3D).size()
	player.launch(Vector3.UP * 8)
	await ticks(6)
	var lifted := player.position.y > 0.3
	await ticks(90)
	Input.action_press("forward")
	await ticks(60)
	var sprinting := player.speed()
	Input.action_press("crouch")
	await ticks(20)
	Input.action_press("jump")
	await ticks(10)
	if OS.get_cmdline_user_args().size() > 0:
		await process_frame
		root.get_texture().get_image().save_png(OS.get_cmdline_user_args()[0])
	Input.action_release("jump")
	Input.action_release("crouch")
	await ticks(60)
	var ok := shapes == 1 and lifted and sprinting > 250.0 and "slide" in seen and "slide jump" in seen and player.position.z < -5.0
	print("%s  %d collision shape, launched %s, sprint %d, events %s, at %s" % ["ok" if ok else "FAIL", shapes, lifted, sprinting, seen, player.position])
	quit(0 if ok else 1)
