# Builds the practice world from the recorded runs, so both the test and the demo use the same one.
extends RefCounted

const M := 0.0254

static func load_runs() -> Dictionary:
	var path := ProjectSettings.globalize_path("res://").path_join("../../../conformance/runs.json")
	return JSON.parse_string(FileAccess.get_file_as_string(path))

static func add_brush(parent: Node, b: Array, visible := false) -> void:
	var body := StaticBody3D.new()
	var shape := CollisionShape3D.new()
	if b[0] == "box":
		var box := BoxShape3D.new()
		box.size = Vector3(b[4], b[5], b[6]) * M
		shape.shape = box
		body.position = Vector3(b[1], b[2] + b[5] / 2.0, b[3]) * M
		body.rotation.y = b[7]
	else: # ramp or hood: x, y, zHigh, zLow, width, height
		var hull := ConvexPolygonShape3D.new()
		var pts := PackedVector3Array()
		for x in [b[1] - b[5] / 2.0, b[1] + b[5] / 2.0]:
			var third := Vector3(x, b[2], b[3]) if b[0] == "ramp" else Vector3(x, b[2] + b[6], b[4])
			pts.append_array([third * M, Vector3(x, b[2], b[4]) * M, Vector3(x, b[2] + b[6], b[3]) * M])
		hull.points = pts
		shape.shape = hull
	body.add_child(shape)
	if visible:
		var mesh := MeshInstance3D.new()
		mesh.mesh = shape.shape.get_debug_mesh() if b[0] != "box" else BoxMesh.new()
		if b[0] == "box": mesh.mesh.size = shape.shape.size
		body.add_child(mesh)
	parent.add_child(body)
