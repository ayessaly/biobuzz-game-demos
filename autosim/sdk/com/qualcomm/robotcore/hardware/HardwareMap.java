package com.qualcomm.robotcore.hardware;

import java.util.*;

public class HardwareMap {
    private final Map<String, HardwareDevice> devices = new LinkedHashMap<>();
    public final DeviceMapping<DcMotor> dcMotor = new DeviceMapping<>(DcMotor.class);
    public final DeviceMapping<CRServo> crservo = new DeviceMapping<>(CRServo.class);
    public final DeviceMapping<VoltageSensor> voltageSensor = new DeviceMapping<>(VoltageSensor.class);

    public void put(String name, HardwareDevice device) { devices.put(name, device); }

    public <T> T tryGet(Class<? extends T> type, String name) {
        HardwareDevice d = devices.get(name.trim());
        return type.isInstance(d) ? type.cast(d) : null;
    }
    public <T> T get(Class<? extends T> type, String name) {
        T d = tryGet(type, name);
        if (d == null) throw new IllegalArgumentException("Unable to find a hardware device with name \"" + name + "\" and type " + type.getSimpleName());
        return d;
    }
    public HardwareDevice get(String name) { return get(HardwareDevice.class, name); }
    public <T> List<T> getAll(Class<? extends T> type) {
        List<T> all = new ArrayList<>();
        for (HardwareDevice d : devices.values()) if (type.isInstance(d)) all.add(type.cast(d));
        return all;
    }

    public class DeviceMapping<D extends HardwareDevice> implements Iterable<D> {
        private final Class<D> type;
        DeviceMapping(Class<D> type) { this.type = type; }
        public D get(String name) { return HardwareMap.this.get(type, name); }
        @Override public Iterator<D> iterator() { return HardwareMap.this.<D>getAll(type).iterator(); }
    }
}
