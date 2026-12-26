# A first-person player. Copy this into your game and change what you like.
extends LegendaryMovementBody

const KEYS := { "forward": KEY_W, "back": KEY_S, "left": KEY_A, "right": KEY_D, "jump": KEY_SPACE, "crouch": KEY_CTRL, "sprint": KEY_SHIFT, "grapple": KEY_Q }

@export var mouse_sensitivity := 0.002
var camera := Camera3D.new()
var eye := 1.5
var bend := { "left": 0.0, "time": 0.0, "since": 0.2, "held": 0.0 } # how far the view still has to turn with a curved wall
var feet := [Vector3.ZERO, Vector3.ZERO] # the last two positions, to draw smoothly at any frame rate

func _ready() -> void:
	for action in KEYS:
		if InputMap.has_action(action): continue
		InputMap.add_action(action)
		var key := InputEventKey.new()
		key.physical_keycode = KEYS[action]
		InputMap.action_add_event(action, key)
	camera.top_level = true
	camera.fov = 80
	add_child(camera)
	feet = [global_position, global_position]

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		yaw -= event.relative.x * mouse_sensitivity
		pitch = clampf(pitch - event.relative.y * mouse_sensitivity, -1.5, 1.5)

func _physics_process(_delta: float) -> void:
	move_input = Vector2(Input.get_axis("left", "right"), Input.get_axis("back", "forward"))
	crouch = Input.is_action_pressed("crouch")
	sprint = Input.is_action_pressed("sprint")
	if Input.is_action_just_pressed("jump"): press_jump()
	if Input.is_action_just_pressed("grapple"): press_grapple()
	for action in ["forward", "back", "left", "right"]:
		if Input.is_action_just_pressed(action): press_move_key()
	tick()
	if wall_turn() != 0.0: # follow curved walls
		bend.left += wall_turn()
		bend.time = minf(bend.since, 0.2) * 1.3
		bend.since = 0.0
	feet = [feet[1], global_position]

func _process(delta: float) -> void:
	eye = lerpf(eye, eye_height(), 1.0 - exp(-14.0 * delta))
	yaw += follow_wall(delta)
	camera.position = feet[0].lerp(feet[1], Engine.get_physics_interpolation_fraction()) + Vector3.UP * eye
	camera.rotation = Vector3(pitch, yaw, 0)

# A curved wall made of flat panels bends in steps. Spread each one over a bit more than the last panel took, so the view turns evenly.
func follow_wall(delta: float) -> float:
	bend.since += delta
	var out: float = bend.left * delta / bend.time if bend.time > delta else bend.left
	bend.left -= out
	bend.time -= delta
	bend.held += out
	var turn: float = bend.held * (1.0 - exp(-20.0 * delta))
	bend.held -= turn
	return turn
