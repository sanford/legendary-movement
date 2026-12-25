# The practice world with a player in it. Click to look around, Esc to let go.
extends Node3D

const Practice := preload("res://practice.gd")
const Player := preload("res://player.gd")

var player := Player.new()
var label := Label.new()
var last := ""

func _ready() -> void:
	for b in Practice.load_runs().practice: Practice.add_brush(self, b, true)
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(-1.0, 0.6, 0)
	sun.shadow_enabled = true
	add_child(sun)
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color("9db4c0")
	env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color = Color("9db4c0")
	env.environment.ambient_light_energy = 0.6
	add_child(env)
	player.position = Vector3(0, 0.01, 0)
	player.moved.connect(func(event: String, _speed: float) -> void: last = event)
	add_child(player)
	add_child(label)

func _process(_delta: float) -> void:
	label.text = "%d in/s   %s   %s" % [player.speed(), player.state(), last]
	if player.position.y < -60:
		player.position = Vector3(0, 0.01, 0)
		player.reset()
