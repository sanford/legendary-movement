# Makes the materials in Content/Course: Neon (the course), Sky, and Light (signs, pads, the rope). Only needed after changing them:
#   UnrealEditor-Cmd "$PWD/LegendaryDemo.uproject" -run=pythonscript -script="$PWD/make_neon.py" -EnablePlugins=PythonScriptPlugin -nullrhi
# They follow the shaders in src/render.js. Inside, everything is in inches with Y up, as it is there.
import unreal

E = unreal.MaterialEditingLibrary

# Colours in src/render.js are what the screen shows. Unreal wants light, and turns it into what the screen shows at the end: toLight.

def make(name, inputs, code):
    path = '/Game/Course/' + name
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        unreal.EditorAssetLibrary.delete_asset(path)
    m = unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, '/Game/Course', unreal.Material, unreal.MaterialFactoryNew())
    m.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    m.set_editor_property('two_sided', True)
    m.set_editor_property('float_precision_mode', unreal.MaterialFloatPrecisionMode.MFPM_FULL)
    custom = E.create_material_expression(m, unreal.MaterialExpressionCustom, -300, 0)
    custom.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT3)
    pins = []
    for pin in inputs:
        one = unreal.CustomInput()
        one.set_editor_property('input_name', pin)
        pins.append(one)
    custom.set_editor_property('inputs', pins)
    custom.set_editor_property('code', code)
    for i, (pin, source) in enumerate(inputs.items()):
        kind, settings, output = source
        node = E.create_material_expression(m, kind, -700, i * 120)
        for key, value in settings.items():
            node.set_editor_property(key, value)
        assert E.connect_material_expressions(node, output, custom, pin), pin
    assert E.connect_material_property(custom, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    assert unreal.EditorAssetLibrary.save_loaded_asset(m)
    print('NEON SAVED', name)


place = (unreal.MaterialExpressionWorldPosition, {}, '')
eye = (unreal.MaterialExpressionCameraPositionWS, {}, '')
time = (unreal.MaterialExpressionTime, {}, '')
uv = lambda i: (unreal.MaterialExpressionTextureCoordinate, {'coordinate_index': i}, '')
number = lambda name: (unreal.MaterialExpressionScalarParameter, {'parameter_name': name}, '')

make('Neon', {
    'Place': place, 'Facing': (unreal.MaterialExpressionVertexNormalWS, {}, ''), 'Eye': eye, 'T': time,
    'Colour': (unreal.MaterialExpressionVectorParameter, {'parameter_name': 'Color', 'default_value': unreal.LinearColor(0.16, 0.55, 1, 1)}, ''),
    'Kind': number('Kind'), 'EdgeA': uv(0), 'EdgeB': uv(1), 'Track': uv(2),
}, '''
struct Kit {
  float3 toLight(float3 c) { c = 1 - exp(-c * 1.25); return pow(c, 2.2); }
  float grid(float2 q, float2 w, float width) {
    w = max(w, 1e-5); float2 g = abs(frac(q - .5) - .5), l = 1 - smoothstep(0, w * width, g);
    return max(l.x, l.y) * saturate(1 - max(w.x, w.y) * 2);
  }
  // A soft pulse of light travelling along the track.
  float pulse(float s, float gap, float speed, float tail, float t) { float f = frac((s - t * speed) / gap); return pow(f, tail) * smoothstep(1, .985, f); }
} K;
float3 P = float3(Place.y, Place.z, -Place.x) / 2.54, I = float3(Eye.y, Eye.z, -Eye.x) / 2.54;
float3 n = normalize(float3(Facing.y, Facing.z, -Facing.x)), view = normalize(I - P);
float3 t = abs(n.y) > .99 ? float3(1, 0, 0) : normalize(cross(float3(0, 1, 0), n)), b = cross(n, t);
float2 p = float2(dot(P, t), dot(P, b)), pw = fwidth(p);
float along = Track.x * 256 + Track.y, aw = fwidth(along);
float d = distance(P, I), e = min(min(EdgeA.x, EdgeA.y), min(EdgeB.x, EdgeB.y)), px = fwidth(e), w = max(2.2, px * 1.1);
float lit = 1 - smoothstep(w - px, w + px, e), glow = lit + .30 * exp(-e / 16), fill = .05;
int k = int(Kind + .5);
if (k != 7) glow += K.grid(p / 64, pw / 64, 1) * .10 + K.grid(p / 256, pw / 256, 1.4) * .22;
if (k == 0) glow += K.pulse(along, 1400, 700, 14, T) * .20;
else if (k == 1) { float v = abs(frac(P.y / 150) - .5) * 150; glow += K.pulse(along + v * .8, 300, 420, 9, T) * .50 + K.grid(p / 64, pw / 64, 1.4) * .16; fill += .10 + .06 * frac(along / 128); }
else if (k == 2) { float s = frac((p.x + p.y) / 90), a = max((pw.x + pw.y) / 90, 1e-5); fill += .22 * smoothstep(.5 - a, .5 + a, s); }
else if (k == 3) { fill += .45 + .20 * sin(T * 3); glow += .15; }
else if (k == 4) glow += K.pulse(along, 220, 520, 5, T) * .40;
else if (k == 5) fill += .9;
else if (k == 6) { float f = frac((P.y - T * 60) / 44); glow += smoothstep(.80, 1, f) * smoothstep(1, .985, f) * .45 * (1 - abs(n.y)); }
else if (k == 7) { float a = along / 96, r = abs(frac(a - .5) - .5) / max(aw / 96, 1e-5); glow += (1 - smoothstep(.6, 1.8, r)) * .30 + K.pulse(along, 380, 900, 6, T) * .30; fill += .06; }
float rim = pow(1 - saturate(dot(n, view)), 3);
float3 glass = float3(.010, .016, .034) + Colour * (fill * .55 + rim * .07) + float3(.02, .03, .06) * max(0, n.y);
float fog = 1 - exp(-pow(d / 7500, 1.5));
float3 c = glass + lerp(Colour, 1, lit * .45) * min(glow, 1.3);
return K.toLight(lerp(c, float3(.035, .022, .085), fog * .9));
''')

# Sky, a skyline on the horizon, and an endless grid far below. All of it is worked out per pixel from the view ray.
make('Sky', {'Place': place, 'Eye': eye, 'T': time, 'Speed': number('Speed')}, '''
struct Kit {
  float3 toLight(float3 c) { c = 1 - exp(-c * 1.25); return pow(c, 2.2); }
  float hash(float n) { return frac(sin(n * 127.1) * 43758.5453); }
  float lines(float2 q, float2 w) { float2 g = abs(frac(q - .5) - .5), l = 1 - smoothstep(0, w * 1.3, g); return max(l.x, l.y) * saturate(1 - max(w.x, w.y) * 2.5); }
} K;
float3 I = float3(Eye.y, Eye.z, -Eye.x) / 2.54, r = normalize(float3(Place.y, Place.z, -Place.x) / 2.54 - I);
float up = r.y, glow = 0;
float h = (-1500 - I.y) / min(up, -1e-4); float2 g = (I + r * h).xz, gw = max(fwidth(g), 1e-3);
float az = atan2(r.x, -r.z) * 24, azw = max(fwidth(az), 1e-5), upw = max(fwidth(up), 1e-6);
float3 c = lerp(float3(.035, .022, .085), float3(.004, .006, .018), smoothstep(0, .45, up));
c += float3(.55, .08, .42) * exp(-abs(up) * 22) * .55;
if (up < 0) {
  float ring = pow(frac((length(g - float2(800, -1400)) - T * 900) / 6000), 24), far = exp(-h / 9000);
  glow = (K.lines(g / 512, gw / 512) * .7 + K.lines(g / 2048, gw / 2048) * .8) * far * (.45 + .35 * Speed + ring * 1.2);
  c = lerp(c, float3(.006, .008, .024), far) + float3(.10, .42, 1) * glow;
} else {
  float i = floor(az), f = frac(az), top = .012 + .085 * pow(K.hash(i), 2.5), e = min(min(f, 1 - f) / azw, (top - up) / upw);
  if (up < top) {
    glow = (1 - smoothstep(.6, 1.8, e)) * .55; c = float3(.012, .010, .034) + float3(.55, .25, 1) * glow;
    c += float3(.30, .55, .95) * step(.82, K.hash(floor(up * 420) * 7.3 + floor(az * 9) * 3.1)) * .22;
  } else {
    float2 q = float2(atan2(r.x, -r.z), up) * 90, s = floor(q);
    c += float3(.7, .8, 1) * step(.985, K.hash(s.x + s.y * 57)) * smoothstep(.16, 0, length(frac(q) - .5)) * .7;
  }
}
return K.toLight(c);
''')

make('Light', {'Colour': (unreal.MaterialExpressionVertexColor, {}, '')}, 'float3 c = 1 - exp(-Colour * 1.25); return pow(c, 2.2) * 1.5;')
