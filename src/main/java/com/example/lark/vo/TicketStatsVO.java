package com.example.lark.vo;

import lombok.Data;

import java.util.Map;

/**
 * 工单概览数字。
 *
 * 生产系统进页面第一眼要能看出"积压多少、我今天干了几单"，
 * 所以这几个数由后端一次聚合出来，前端不再为四个数字各发一次请求。
 * byType 用 Map<String, Long>：key 是类型 code，前端配合 /ticket/dict 翻译。
 */
@Data
public class TicketStatsVO {

    /** 工单池待接单（PENDING 且无处理人） */
    private long pending;

    /** 全系统处理中 */
    private long processing;

    /** 全系统已关闭 */
    private long closed;

    /** 今日新增工单 */
    private long todayCreated;

    /** 当前登录人处理中的数量 */
    private long mineProcessing;

    /** 当前登录人提交、还没关闭的数量（含待处理 + 处理中） */
    private long mineOpen;

    /** 按类型分布，只统计未关闭的，用于看"哪类问题最多" */
    private Map<String, Long> openByType;
}
