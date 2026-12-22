package com.example.lark.common;

import com.example.lark.vo.DictItemVO;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 工单字典：状态 / 类型 / 优先级 / 流转动作。
 *
 * 生产环境里这些值不该满项目散着写字符串，否则改一个值要全项目搜。
 * 集中在这里有三个好处：
 * 1) Service 校验和 Controller 的 /ticket/dict 用同一份数据，前后端不会对不上；
 * 2) tone 字段直接告诉前端徽标用哪套配色，前端不用再维护一份映射；
 * 3) 以后改成"从数据库 t_dict 表读"，只动这个类。
 */
public final class TicketDict {

    private TicketDict() {
    }

    // ============ 状态 ============
    public static final String ST_PENDING = "PENDING";
    public static final String ST_PROCESSING = "PROCESSING";
    public static final String ST_CLOSED = "CLOSED";
    public static final String ST_CANCELED = "CANCELED";

    // ============ 流转动作 ============
    public static final String AC_CREATE = "CREATE";
    public static final String AC_CLAIM = "CLAIM";
    public static final String AC_TRANSFER = "TRANSFER";
    public static final String AC_CLOSE = "CLOSE";
    public static final String AC_CANCEL = "CANCEL";
    public static final String AC_COMMENT = "COMMENT";

    /** value -> 中文名，LinkedHashMap 保证接口返回顺序稳定（下拉框不会每次顺序变） */
    private static final Map<String, String> TYPE = new LinkedHashMap<>();
    private static final Map<String, String> PRIORITY = new LinkedHashMap<>();
    private static final Map<String, String> STATUS = new LinkedHashMap<>();

    static {
        TYPE.put("IT", "IT 运维");
        TYPE.put("ACCOUNT", "账号权限");
        TYPE.put("HR", "人事行政");
        TYPE.put("FINANCE", "财务报销");
        TYPE.put("OFFICE", "办公环境");
        TYPE.put("OTHER", "其他");

        PRIORITY.put("LOW", "低");
        PRIORITY.put("NORMAL", "普通");
        PRIORITY.put("HIGH", "高");
        PRIORITY.put("URGENT", "紧急");

        STATUS.put(ST_PENDING, "待处理");
        STATUS.put(ST_PROCESSING, "处理中");
        STATUS.put(ST_CLOSED, "已关闭");
        STATUS.put(ST_CANCELED, "已撤回");
    }

    /** tone 就是前端徽标 class 的后缀：st-pending / st-processing / pr-urgent ... */
    private static List<DictItemVO> toItems(Map<String, String> source, String prefix, boolean lowerTone) {
        List<DictItemVO> list = new ArrayList<>(source.size());
        source.forEach((value, label) -> {
            String tone = lowerTone ? value.toLowerCase() : value;
            list.add(new DictItemVO(value, label, prefix + "-" + tone));
        });
        return list;
    }

    public static List<DictItemVO> typeItems() {
        return toItems(TYPE, "st", true);
    }

    public static List<DictItemVO> priorityItems() {
        return toItems(PRIORITY, "pr", true);
    }

    public static List<DictItemVO> statusItems() {
        return toItems(STATUS, "st", true);
    }

    public static Map<String, String> typeMap() {
        return TYPE;
    }

    public static Map<String, String> priorityMap() {
        return PRIORITY;
    }

    public static Map<String, String> statusMap() {
        return STATUS;
    }

    public static String typeLabel(String value) {
        return TYPE.getOrDefault(value, value);
    }

    public static boolean validType(String value) {
        return value != null && TYPE.containsKey(value);
    }

    public static boolean validPriority(String value) {
        return value != null && PRIORITY.containsKey(value);
    }
}
